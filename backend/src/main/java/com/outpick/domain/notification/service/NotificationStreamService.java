package com.outpick.domain.notification.service;

import com.outpick.domain.notification.repository.NotificationStore;
import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.HttpSessionEvent;
import jakarta.servlet.http.HttpSessionIdListener;
import jakarta.servlet.http.HttpSessionListener;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationStreamService implements HttpSessionListener, HttpSessionIdListener {
    private static final long STREAM_TIMEOUT_MILLIS = Duration.ofMinutes(30).toMillis();
    private static final int MAX_PENDING_EVENTS = 64;
    private static final int REPLAY_BATCH_SIZE = 100;

    private final NotificationStore notificationStore;
    private final ConcurrentHashMap<Long, Set<Connection>> connectionsByMember = new ConcurrentHashMap<>();

    public SseEmitter open(long memberId, HttpSession session, Long lastNotificationId) {
        var sessionId = session.getId();
        var emitter = new SseEmitter(STREAM_TIMEOUT_MILLIS);
        var connection = new Connection(memberId, sessionId, emitter);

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
                if (!isCurrentSession(session, sessionId)) {
                    close(connection);
                    return emitter;
                }
                connection.lastQueuedNotificationId = cursor;
                if (connection.recovering) {
                    Thread.startVirtualThread(() -> replay(connection, cursor));
                } else {
                    send(connection, ready(cursor));
                }
            } catch (RuntimeException exception) {
                close(connection);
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

                var ids = notificationStore.findNotificationIdsAfter(connection.memberId, cursor, REPLAY_BATCH_SIZE);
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
            log.warn("재연결 알림 복구 실패. memberId={}", connection.memberId, exception);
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

    @Override
    public void sessionDestroyed(HttpSessionEvent event) {
        closeSession(event.getSession().getId());
    }

    @Override
    public void sessionIdChanged(HttpSessionEvent event, String oldSessionId) {
        closeSession(oldSessionId);
    }

    private boolean isCurrentSession(HttpSession session, String sessionId) {
        try {
            // 연결 등록 중 세션이 무효화됐다면 getCreationTime()에서 IllegalStateException이 발생한다.
            session.getCreationTime();
            return sessionId.equals(session.getId());
        } catch (IllegalStateException exception) {
            return false;
        }
    }

    private void closeSession(String sessionId) {
        connectionsByMember.values().forEach(connections -> connections.stream()
                .filter(connection -> connection.sessionId.equals(sessionId))
                .forEach(this::close));
    }

    private void close(Connection connection) {
        remove(connection);
        connection.emitter.complete();
    }

    private boolean send(Connection connection, SseEmitter.SseEventBuilder event) {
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
        remove(connection);
        Thread.startVirtualThread(connection.emitter::complete);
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

    private void remove(Connection connection) {
        synchronized (connection) {
            connection.closed = true;
            connection.pending.clear();
        }
        connectionsByMember.computeIfPresent(connection.memberId, (memberId, connections) -> {
            connections.remove(connection);
            return connections.isEmpty() ? null : connections;
        });
    }

    @RequiredArgsConstructor
    private static class Connection {
        private final long memberId;
        private final String sessionId;
        private final SseEmitter emitter;
        private final ArrayDeque<SseEmitter.SseEventBuilder> pending = new ArrayDeque<>();
        private long lastQueuedNotificationId;
        private boolean recovering;
        private boolean replayRequested;
        private boolean draining;
        private boolean closed;
    }
}
