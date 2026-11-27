package com.outpick.domain.notification.service;

import com.outpick.domain.notification.repository.NotificationStore;
import jakarta.servlet.http.HttpSession;
import jakarta.servlet.http.HttpSessionEvent;
import jakarta.servlet.http.HttpSessionIdListener;
import jakarta.servlet.http.HttpSessionListener;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Duration;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Service
@RequiredArgsConstructor
public class NotificationStreamService implements HttpSessionListener, HttpSessionIdListener {
    private static final long STREAM_TIMEOUT_MILLIS = Duration.ofMinutes(30).toMillis();

    private final NotificationStore notificationStore;
    private final ConcurrentHashMap<Long, Set<Connection>> connectionsByMember = new ConcurrentHashMap<>();

    public SseEmitter open(long memberId, HttpSession session) {
        var sessionId = session.getId();
        long latestNotificationId = notificationStore.findLatestNotificationId(memberId);
        var emitter = new SseEmitter(STREAM_TIMEOUT_MILLIS);
        var connection = new Connection(memberId, sessionId, emitter);

        emitter.onCompletion(() -> remove(connection));
        emitter.onTimeout(() -> remove(connection));
        emitter.onError(error -> remove(connection));

        connectionsByMember.compute(memberId, (id, connections) -> {
            Set<Connection> memberConnections = connections == null ? ConcurrentHashMap.newKeySet() : connections;
            memberConnections.add(connection);
            return memberConnections;
        });

        if (!isCurrentSession(session, sessionId)) {
            close(connection);
            return emitter;
        }
        send(connection, SseEmitter.event().name("ready").id(Long.toString(latestNotificationId)).data("{}"));
        return emitter;
    }

    @Scheduled(fixedDelayString = "${outpick.notifications.heartbeat-delay:15s}")
    public void sendHeartbeat() {
        connectionsByMember.values().forEach(connections -> connections.forEach(connection ->
                send(connection, SseEmitter.event().comment("heartbeat"))));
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
                .filter(connection -> connection.sessionId().equals(sessionId))
                .forEach(this::close));
    }

    private void close(Connection connection) {
        remove(connection);
        connection.emitter().complete();
    }

    private void send(Connection connection, SseEmitter.SseEventBuilder event) {
        try {
            connection.emitter().send(event);
        } catch (IOException | IllegalStateException exception) {
            remove(connection);
        }
    }

    private void remove(Connection connection) {
        connectionsByMember.computeIfPresent(connection.memberId(), (memberId, connections) -> {
            connections.remove(connection);
            return connections.isEmpty() ? null : connections;
        });
    }

    private record Connection(long memberId, String sessionId, SseEmitter emitter) {
    }
}
