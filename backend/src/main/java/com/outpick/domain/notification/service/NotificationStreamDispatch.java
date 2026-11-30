package com.outpick.domain.notification.service;

import com.outpick.domain.notification.repository.NotificationStore;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

@Slf4j
@Component
@RequiredArgsConstructor
public class NotificationStreamDispatch {
    private final NotificationStore notificationStore;
    private final NotificationStreamService notificationStreamService;
    private final ThreadPoolExecutor dispatcher = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(256), Thread.ofPlatform().daemon().name("notification-dispatch").factory());

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onNotificationsSaved(NotificationsSaved event) {
        try {
            dispatcher.execute(() -> dispatch(event.eventId()));
        } catch (RejectedExecutionException exception) {
            log.warn("실시간 알림 전송 대기열 등록 실패. eventId={}", event.eventId());
            notificationStreamService.reconnectAfterDispatchFailure();
        }
    }

    private void dispatch(long eventId) {
        try {
            for (var recipient : notificationStore.findRecipientsForEvent(eventId)) {
                notificationStreamService.sendNotification(recipient.memberId(), recipient.notificationId());
            }
        } catch (RuntimeException exception) {
            log.warn("저장된 알림의 실시간 전송 준비 실패. eventId={}", eventId, exception);
            notificationStreamService.reconnectAfterDispatchFailure();
        }
    }

    @PreDestroy
    void stopDispatcher() {
        dispatcher.shutdownNow();
    }

    public record NotificationsSaved(long eventId) {
    }
}
