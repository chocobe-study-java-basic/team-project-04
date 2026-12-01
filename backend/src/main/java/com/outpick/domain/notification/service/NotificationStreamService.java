package com.outpick.domain.notification.service;

import com.outpick.domain.member.repository.MemberRepository;
import com.outpick.domain.member.security.MemberAuthenticationRevoked;
import com.outpick.domain.member.security.MemberPrincipal;
import com.outpick.domain.notification.repository.NotificationStore;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationStreamService {
    private static final long STREAM_TIMEOUT_MILLIS = Duration.ofMinutes(30).toMillis();
    private static final int MAX_PENDING_EVENTS = 64;
    private static final int REPLAY_BATCH_SIZE = 100;

    private final NotificationStore notificationStore;
    private final MemberRepository members;
    private final Clock clock;
    private final ConcurrentHashMap<Long, Set<Connection>> connectionsByMember = new ConcurrentHashMap<>();
    private final ScheduledThreadPoolExecutor expiryScheduler = createExpiryScheduler();

    public SseEmitter open(MemberPrincipal principal, Long lastNotificationId) {
        if (!clock.instant().isBefore(principal.accessExpiresAt())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        long memberId = principal.memberId();
        var emitter = new SseEmitter(STREAM_TIMEOUT_MILLIS);
        var connection = new Connection(principal, emitter);

        emitter.onCompletion(() -> remove(connection));
        emitter.onTimeout(() -> remove(connection));
        emitter.onError(error -> remove(connection));

        synchronized (connection) {
            connection.recovering = lastNotificationId != null;
            connectionsByMember.compute(memberId, (id, connections) -> {
                Set<Connection> memberConnections = connections == null ? ConcurrentHashMap.newKeySet() : connections;
                memberConnections.add(connection);
                return memberConnections;
            });

            try {
                long cursor = connection.recovering ? lastNotificationId
                        : notificationStore.findLatestNotificationId(memberId);
                // 인증 필터를 통과한 뒤 로그아웃이 확정됐을 수 있으므로 연결 등록 후 버전을 다시 확인한다.
                boolean current = members.existsByIdAndAuthVersionAndStatus(memberId, principal.authVersion(), "ACTIVE");
                var remaining = Duration.between(clock.instant(), principal.accessExpiresAt());
                if (!current || remaining.isNegative() || remaining.isZero()) {
                    throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
                }
                connection.expiry = expiryScheduler.schedule(() -> closeAsync(connection),
                        remaining.toNanos(), TimeUnit.NANOSECONDS);
                connection.lastQueuedNotificationId = cursor;
                if (connection.recovering) {
                    Thread.startVirtualThread(() -> replay(connection, cursor));
                } else {
                    send(connection, ready(cursor));
                }
            } catch (RuntimeException exception) {
                closeAsync(connection);
                throw exception;
            }
        }
        return emitter;
    }

    private void replay(Connection connection, long cursor) {
        try {
            while (true) {
                synchronized (connection) {
                    if (connection.closed) {
                        return;
                    }
                    connection.replayRequested = false;
                }

                var ids = notificationStore.findNotificationIdsAfter(connection.principal.memberId(), cursor, REPLAY_BATCH_SIZE);
                synchronized (connection) {
                    if (connection.closed) {
                        return;
                    }
                    if (ids.isEmpty()) {
                        // 마지막 조회 중 도착한 알림을 확인한 뒤 ready와 실시간 전환을 함께 처리한다.
                        if (connection.replayRequested) {
                            continue;
                        }
                        connection.lastQueuedNotificationId = cursor;
                        connection.pending.addLast(ready(cursor));
                        connection.draining = true;
                        connection.recovering = false;
                    }
                }
                if (ids.isEmpty()) {
                    drain(connection);
                    return;
                }

                cursor = ids.getLast();
                var event = SseEmitter.event().name("notification-replay").id(Long.toString(cursor))
                        .data(Map.of("notificationIds", ids.stream().map(String::valueOf).toList()),
                                MediaType.APPLICATION_JSON);
                if (!send(connection, event)) {
                    return;
                }
            }
        } catch (RuntimeException exception) {
            log.warn("재연결 알림 복구 실패. memberId={}", connection.principal.memberId(), exception);
            closeAsync(connection);
        }
    }

    private SseEmitter.SseEventBuilder ready(long cursor) {
        return SseEmitter.event().name("ready").id(Long.toString(cursor)).data("{}");
    }

    void sendNotification(long memberId, long notificationId) {
        var connections = connectionsByMember.get(memberId);
        if (connections == null) {
            return;
        }
        var id = Long.toString(notificationId);
        connections.forEach(connection -> enqueue(connection, notificationId,
                SseEmitter.event().name("notification").id(id)
                        .data(Map.of("notificationId", id), MediaType.APPLICATION_JSON)));
    }

    void reconnectAfterDispatchFailure() {
        // 수신자를 확인하지 못했으므로 기존 연결을 재연결시켜 마지막 수신 위치부터 복구한다.
        connectionsByMember.values().stream().flatMap(Set::stream).toList().forEach(this::closeAsync);
    }

    @Scheduled(fixedDelayString = "${outpick.notifications.heartbeat-delay:15s}")
    public void sendHeartbeat() {
        connectionsByMember.values().forEach(connections -> connections.forEach(connection ->
                enqueue(connection, 0, SseEmitter.event().comment("heartbeat"))));
    }

    @TransactionalEventListener
    void closeRevokedConnections(MemberAuthenticationRevoked event) {
        var connections = connectionsByMember.get(event.memberId());
        if (connections != null) {
            connections.stream()
                    .filter(connection -> connection.principal.authVersion() <= event.authVersion())
                    .toList().forEach(this::closeAsync);
        }
    }

    private static ScheduledThreadPoolExecutor createExpiryScheduler() {
        var scheduler = new ScheduledThreadPoolExecutor(1, Thread.ofPlatform().daemon().name("sse-token-expiry").factory());
        scheduler.setRemoveOnCancelPolicy(true);
        return scheduler;
    }

    @PreDestroy
    void stopExpiryScheduler() {
        expiryScheduler.shutdownNow();
    }

    private boolean send(Connection connection, SseEmitter.SseEventBuilder event) {
        if (connection.closed) {
            return false;
        }
        if (!clock.instant().isBefore(connection.principal.accessExpiresAt())) {
            closeAsync(connection);
            return false;
        }
        try {
            connection.emitter.send(event);
            return true;
        } catch (IOException | IllegalStateException exception) {
            remove(connection);
            return false;
        }
    }

    private void enqueue(Connection connection, long notificationId, SseEmitter.SseEventBuilder event) {
        synchronized (connection) {
            if (connection.closed || (notificationId > 0 && notificationId <= connection.lastQueuedNotificationId)) {
                return;
            }
            if (connection.recovering) {
                // 복구 도중에는 전송 요청을 DB 재조회 신호로 사용하고 연결 유지 주석은 생략한다.
                if (notificationId > 0) {
                    connection.replayRequested = true;
                }
                return;
            }
            if (connection.pending.size() < MAX_PENDING_EVENTS) {
                connection.pending.addLast(event);
                if (notificationId > 0) {
                    connection.lastQueuedNotificationId = notificationId;
                }
                if (!connection.draining) {
                    connection.draining = true;
                    Thread.startVirtualThread(() -> drain(connection));
                }
                return;
            }
        }
        // 처리 속도를 따라오지 못하는 연결을 분리하고, 종료 처리도 다른 연결의 전송과 분리한다.
        closeAsync(connection);
    }

    private void closeAsync(Connection connection) {
        if (remove(connection)) {
            Thread.startVirtualThread(connection.emitter::complete);
        }
    }

    private void drain(Connection connection) {
        while (true) {
            SseEmitter.SseEventBuilder event;
            synchronized (connection) {
                event = connection.pending.pollFirst();
                if (event == null) {
                    connection.draining = false;
                    return;
                }
            }
            send(connection, event);
        }
    }

    private boolean remove(Connection connection) {
        synchronized (connection) {
            if (connection.closed) {
                return false;
            }
            connection.closed = true;
            connection.pending.clear();
            if (connection.expiry != null) {
                connection.expiry.cancel(false);
            }
        }
        connectionsByMember.computeIfPresent(connection.principal.memberId(), (memberId, connections) -> {
            connections.remove(connection);
            return connections.isEmpty() ? null : connections;
        });
        return true;
    }

    @RequiredArgsConstructor
    private static class Connection {
        private final MemberPrincipal principal;
        private final SseEmitter emitter;
        private final ArrayDeque<SseEmitter.SseEventBuilder> pending = new ArrayDeque<>();
        private long lastQueuedNotificationId;
        private boolean recovering;
        private boolean replayRequested;
        private boolean draining;
        private volatile boolean closed;
        private ScheduledFuture<?> expiry;
    }
}
