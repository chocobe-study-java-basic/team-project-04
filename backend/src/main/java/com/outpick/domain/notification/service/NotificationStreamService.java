package com.outpick.domain.notification.service;

import com.outpick.domain.notification.repository.NotificationStore;
import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.HttpSessionEvent;
import jakarta.servlet.http.HttpSessionIdListener;
import jakarta.servlet.http.HttpSessionListener;
import lombok.RequiredArgsConstructor;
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

@Service
@RequiredArgsConstructor
public class NotificationStreamService implements HttpSessionListener, HttpSessionIdListener {
    private static final long STREAM_TIMEOUT_MILLIS = Duration.ofMinutes(30).toMillis();
    private static final int MAX_PENDING_EVENTS = 64;

    private final NotificationStore notificationStore;
    private final ConcurrentHashMap<Long, Set<Connection>> connectionsByMember = new ConcurrentHashMap<>();

    public SseEmitter open(long memberId, HttpSession session) {
        var sessionId = session.getId();
        var emitter = new SseEmitter(STREAM_TIMEOUT_MILLIS);
        var connection = new Connection(memberId, sessionId, emitter);

        emitter.onCompletion(() -> remove(connection));
        emitter.onTimeout(() -> remove(connection));
        emitter.onError(error -> remove(connection));

        synchronized (connection) {
            connectionsByMember.compute(memberId, (id, connections) -> {
                Set<Connection> memberConnections = connections == null ? ConcurrentHashMap.newKeySet() : connections;
                memberConnections.add(connection);
                return memberConnections;
            });

            try {
                // 신규 알림을 대기열에 넣기 전에 첫 연결의 기준점과 ready 이벤트를 확정한다.
                long latestNotificationId = notificationStore.findLatestNotificationId(memberId);
                if (!isCurrentSession(session, sessionId)) {
                    close(connection);
                    return emitter;
                }
                connection.lastQueuedNotificationId = latestNotificationId;
                send(connection, SseEmitter.event().name("ready").id(Long.toString(latestNotificationId)).data("{}"));
            } catch (RuntimeException exception) {
                close(connection);
                throw exception;
            }
        }
        return emitter;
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

    private void send(Connection connection, SseEmitter.SseEventBuilder event) {
        try {
            connection.emitter.send(event);
        } catch (IOException | IllegalStateException exception) {
            remove(connection);
        }
    }

    private void enqueue(Connection connection, long notificationId, SseEmitter.SseEventBuilder event) {
        synchronized (connection) {
            if (connection.closed || (notificationId > 0 && notificationId <= connection.lastQueuedNotificationId)) {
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
        private boolean draining;
        private boolean closed;
    }
}
