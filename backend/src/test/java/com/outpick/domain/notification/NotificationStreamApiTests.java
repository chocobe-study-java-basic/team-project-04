package com.outpick.domain.notification;

import com.outpick.domain.member.repository.MemberRepository;
import com.outpick.domain.member.security.MemberSessionPrincipal;
import com.outpick.domain.notification.controller.NotificationController;
import com.outpick.domain.notification.repository.NotificationStore;
import com.outpick.domain.notification.repository.NotificationStore.NotificationRecipient;
import com.outpick.domain.notification.service.NotificationInboxService;
import com.outpick.domain.notification.service.NotificationStreamDispatch;
import com.outpick.domain.notification.service.NotificationStreamDispatch.NotificationsSaved;
import com.outpick.domain.notification.service.NotificationStreamService;
import com.outpick.global.config.SecurityConfig;
import com.outpick.global.config.WebConfig;
import jakarta.servlet.AsyncEvent;
import jakarta.servlet.http.HttpSessionEvent;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockAsyncContext;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.AbstractPlatformTransactionManager;
import org.springframework.transaction.support.DefaultTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(NotificationController.class)
@Import({WebConfig.class, SecurityConfig.class, NotificationStreamService.class, NotificationStreamDispatch.class,
        NotificationStreamApiTests.MvcSecurity.class})
class NotificationStreamApiTests {
    private static final String STREAM = "/api/v1/members/me/notifications/stream";

    @Autowired MockMvc mvc;
    @Autowired NotificationStreamService streams;
    @Autowired ApplicationEventPublisher events;
    @MockitoBean MemberRepository members;
    @MockitoBean NotificationInboxService inbox;
    @MockitoBean NotificationStore store;

    @TestConfiguration(proxyBeanMethods = false)
    @EnableWebSecurity
    @EnableTransactionManagement
    static class MvcSecurity {
    }

    @Test
    @DisplayName("미로그인 요청은 거절하고 인증된 회원의 기준점으로 SSE를 연다")
    void opensStreamForSignedInMember() throws Exception {
        mvc.perform(get(STREAM)).andExpect(status().isUnauthorized());
        var session = memberSession(42);
        when(store.findLatestNotificationId(42)).thenReturn(123L);

        try {
            var stream = open(session);
            assertThat(stream.getResponse().getContentAsString()).contains("event:ready\n", "id:123\n");
        } finally {
            streams.sessionDestroyed(new HttpSessionEvent(session));
        }
    }

    @Test
    @DisplayName("한 탭의 타임아웃은 다른 탭을 닫지 않고 세션 종료는 해당 세션의 연결만 닫는다")
    void removesOnlyTheAffectedConnections() throws Exception {
        var firstSession = memberSession(42);
        var secondSession = memberSession(42);
        try {
            var firstTab = open(firstSession);
            var secondTab = open(firstSession);
            var otherSessionTab = open(secondSession);
            assertThat(firstTab.getResponse().getContentAsString()).contains("id:0\n");

            var context = (MockAsyncContext) firstTab.getRequest().getAsyncContext();
            for (var listener : context.getListeners()) {
                listener.onTimeout(new AsyncEvent(context));
            }
            streams.sendHeartbeat();

            assertThat(firstTab.getResponse().getContentAsString()).doesNotContain(":heartbeat");
            await().atMost(Duration.ofSeconds(2)).untilAsserted(() -> {
                assertThat(secondTab.getResponse().getContentAsString()).contains(":heartbeat\n");
                assertThat(otherSessionTab.getResponse().getContentAsString()).contains(":heartbeat\n");
            });

            streams.sessionDestroyed(new HttpSessionEvent(firstSession));
            assertThat(secondTab.getAsyncResult(1000)).isNull();
            assertThat(otherSessionTab.getRequest().isAsyncStarted()).isTrue();
            String closedBody = secondTab.getResponse().getContentAsString();

            streams.sendHeartbeat();
            assertThat(secondTab.getResponse().getContentAsString()).isEqualTo(closedBody);
            await().atMost(Duration.ofSeconds(2)).untilAsserted(() ->
                    assertThat(otherSessionTab.getResponse().getContentAsString().split(":heartbeat", -1)).hasSize(3));
        } finally {
            streams.sessionDestroyed(new HttpSessionEvent(firstSession));
            streams.sessionDestroyed(new HttpSessionEvent(secondSession));
        }
    }

    @Test
    @DisplayName("커밋한 알림만 수신 회원의 각 탭에 순서대로 전달한다")
    void sendsOnlyCommittedNotificationsToRecipientTabs() throws Exception {
        var recipient = memberSession(42);
        var other = memberSession(43);
        when(store.findLatestNotificationId(42)).thenReturn(10L);
        when(store.findRecipientsForEvent(101)).thenReturn(List.of(new NotificationRecipient(42, 10)));
        when(store.findRecipientsForEvent(102)).thenReturn(List.of(new NotificationRecipient(42, 11)));
        when(store.findRecipientsForEvent(103)).thenReturn(List.of(new NotificationRecipient(42, 12)));
        when(store.findRecipientsForEvent(104)).thenReturn(List.of(new NotificationRecipient(42, 13)));

        try {
            var firstTab = open(recipient);
            var secondTab = open(recipient);
            var otherTab = open(other);
            var transactions = new TransactionTemplate(new TestTransactionManager());
            transactions.executeWithoutResult(status -> {
                events.publishEvent(new NotificationsSaved(104));
                status.setRollbackOnly();
            });
            transactions.executeWithoutResult(status -> events.publishEvent(new NotificationsSaved(101)));
            transactions.executeWithoutResult(status -> {
                events.publishEvent(new NotificationsSaved(102));
                verify(store, never()).findRecipientsForEvent(102);
            });
            transactions.executeWithoutResult(status -> events.publishEvent(new NotificationsSaved(103)));

            await().atMost(Duration.ofSeconds(2)).untilAsserted(() -> {
                for (var tab : List.of(firstTab, secondTab)) {
                    assertThat(tab.getResponse().getContentAsString()).containsSubsequence("event:ready\n", "id:10\n",
                            "event:notification\n", "id:11\n", "data:{\"notificationId\":\"11\"}\n",
                            "event:notification\n", "id:12\n", "data:{\"notificationId\":\"12\"}\n")
                            .doesNotContain("\"notificationId\":\"10\"", "id:13\n");
                }
            });
            assertThat(otherTab.getResponse().getContentAsString()).doesNotContain("event:notification\n");
            verify(store, never()).findRecipientsForEvent(104);
        } finally {
            streams.sessionDestroyed(new HttpSessionEvent(recipient));
            streams.sessionDestroyed(new HttpSessionEvent(other));
        }
    }

    @Test
    @DisplayName("첫 기준점 0부터 내 알림만 묶음으로 복구하며 다시 연결하면 받은 묶음 다음부터 이어받는다")
    void replaysOwnNotificationsFromTheLastReceivedBatch() throws Exception {
        var session = memberSession(42);
        when(store.findLatestNotificationId(42)).thenReturn(0L, 108L);
        when(store.findNotificationIdsAfter(eq(42L), eq(0L), anyInt())).thenReturn(List.of(103L, 106L));
        when(store.findNotificationIdsAfter(eq(42L), eq(106L), anyInt())).thenReturn(List.of(108L));
        try {
            assertThat(open(session).getResponse().getContentAsString()).contains("id:0\n");
            var replay = open(session, "0");
            await().atMost(Duration.ofSeconds(2)).untilAsserted(() ->
                    assertThat(replay.getResponse().getContentAsString()).containsSubsequence(
                            "event:notification-replay\nid:106\ndata:{\"notificationIds\":[\"103\",\"106\"]}\n",
                            "event:notification-replay\nid:108\ndata:{\"notificationIds\":[\"108\"]}\n",
                            "event:ready\nid:108\n"));
            var resumed = open(session, "106");
            await().atMost(Duration.ofSeconds(2)).untilAsserted(() ->
                    assertThat(resumed.getResponse().getContentAsString())
                            .containsSubsequence("event:notification-replay\nid:108\n", "event:ready\nid:108\n")
                            .doesNotContain("\"103\"", "\"106\""));

            var fresh = open(session);
            assertThat(fresh.getResponse().getContentAsString()).contains("event:ready\nid:108\n")
                    .doesNotContain("event:notification-replay\n");
        } finally {
            streams.sessionDestroyed(new HttpSessionEvent(session));
        }
    }

    @Test
    @DisplayName("마지막 복구 조회 중에 도착한 신호를 복구하고 ready 이후의 알림은 실시간으로 전송한다")
    void catchesUpDuringReplayBeforeSwitchingToLive() throws Exception {
        var session = memberSession(42);
        var replayQueryStarted = new CountDownLatch(1);
        var finishReplayQuery = new CountDownLatch(1);
        var dispatchFinished = new CountDownLatch(1);
        when(store.findNotificationIdsAfter(eq(42L), eq(100L), anyInt())).thenReturn(List.of(103L, 108L));
        when(store.findNotificationIdsAfter(eq(42L), eq(108L), anyInt())).thenAnswer(invocation -> {
            replayQueryStarted.countDown();
            assertThat(finishReplayQuery.await(5, TimeUnit.SECONDS)).isTrue();
            return List.of();
        }).thenReturn(List.of(110L));
        when(store.findRecipientsForEvent(201)).thenReturn(List.of(new NotificationRecipient(42, 110)));
        when(store.findRecipientsForEvent(202)).thenAnswer(invocation -> {
            dispatchFinished.countDown();
            return List.of();
        });
        when(store.findRecipientsForEvent(203)).thenReturn(List.of(new NotificationRecipient(42, 115)));
        try {
            var stream = open(session, "100");
            assertThat(replayQueryStarted.await(2, TimeUnit.SECONDS)).isTrue();
            commitNotifications(201);
            commitNotifications(202);
            assertThat(dispatchFinished.await(2, TimeUnit.SECONDS)).isTrue();
            finishReplayQuery.countDown();

            await().atMost(Duration.ofSeconds(2)).untilAsserted(() ->
                    assertThat(stream.getResponse().getContentAsString()).contains("event:ready\nid:110\n"));
            commitNotifications(203);
            await().atMost(Duration.ofSeconds(2)).untilAsserted(() ->
                    assertThat(stream.getResponse().getContentAsString()).containsSubsequence(
                            "event:notification-replay\nid:108\n", "event:notification-replay\nid:110\n",
                            "event:ready\nid:110\n", "event:notification\nid:115\n")
                            .doesNotContain("event:notification\nid:110\n"));
        } finally {
            finishReplayQuery.countDown();
            streams.sessionDestroyed(new HttpSessionEvent(session));
        }
    }

    @Test
    @DisplayName("수신자 조회 실패 시 기존 연결을 종료해 다음 알림이 건너뛴 ID를 재연결에서 복구한다")
    void reconnectsAfterRecipientLookupFailure() throws Exception {
        var session = memberSession(42);
        when(store.findLatestNotificationId(42)).thenReturn(100L);
        when(store.findRecipientsForEvent(201)).thenThrow(new IllegalStateException("수신자 조회 실패"));
        when(store.findRecipientsForEvent(202)).thenReturn(List.of(new NotificationRecipient(42, 108)));
        when(store.findNotificationIdsAfter(eq(42L), eq(100L), anyInt())).thenReturn(List.of(103L, 108L));
        try {
            var oldStream = open(session);
            commitNotifications(201);
            commitNotifications(202);
            assertThat(oldStream.getAsyncResult(2000)).isNull();
            assertThat(oldStream.getResponse().getContentAsString()).doesNotContain("id:108\n");

            var newStream = open(session, "100");
            await().atMost(Duration.ofSeconds(2)).untilAsserted(() ->
                    assertThat(newStream.getResponse().getContentAsString()).containsSubsequence(
                            "event:notification-replay\nid:108\ndata:{\"notificationIds\":[\"103\",\"108\"]}\n",
                            "event:ready\nid:108\n"));
        } finally {
            streams.sessionDestroyed(new HttpSessionEvent(session));
        }
    }

    @Test
    @DisplayName("전송 준비 대기열이 가득 차면 연결을 종료하고 거절된 알림을 재연결에서 복구한다")
    void reconnectsAfterDispatchQueueRejectsAnEvent() throws Exception {
        var session = memberSession(42);
        var dispatchStarted = new CountDownLatch(1);
        var releaseDispatcher = new CountDownLatch(1);
        var queueDrained = new CountDownLatch(1);
        long firstEvent = 300;
        long lastQueuedEvent = firstEvent + 256;
        long rejectedEvent = lastQueuedEvent + 1;
        when(store.findLatestNotificationId(42)).thenReturn(100L);
        when(store.findRecipientsForEvent(firstEvent)).thenAnswer(invocation -> {
            dispatchStarted.countDown();
            assertThat(releaseDispatcher.await(10, TimeUnit.SECONDS)).isTrue();
            return List.of();
        });
        when(store.findRecipientsForEvent(lastQueuedEvent)).thenAnswer(invocation -> {
            queueDrained.countDown();
            return List.of();
        });
        when(store.findNotificationIdsAfter(eq(42L), eq(100L), anyInt())).thenReturn(List.of(103L));
        try {
            var oldStream = open(session);
            commitNotifications(firstEvent);
            assertThat(dispatchStarted.await(2, TimeUnit.SECONDS)).isTrue();
            for (long eventId = firstEvent + 1; eventId <= rejectedEvent; eventId++) {
                commitNotifications(eventId);
            }
            assertThat(oldStream.getAsyncResult(2000)).isNull();
            var newStream = open(session, "100");
            await().atMost(Duration.ofSeconds(2)).untilAsserted(() ->
                    assertThat(newStream.getResponse().getContentAsString()).containsSubsequence(
                            "event:notification-replay\nid:103\n", "event:ready\nid:103\n"));
        } finally {
            releaseDispatcher.countDown();
            streams.sessionDestroyed(new HttpSessionEvent(session));
        }
        assertThat(queueDrained.await(2, TimeUnit.SECONDS)).isTrue();
        verify(store, never()).findRecipientsForEvent(rejectedEvent);
    }

    @Test
    @DisplayName("음수나 숫자 범위를 초과한 재연결 ID는 400으로 거절한다")
    void rejectsInvalidCursor() throws Exception {
        var session = memberSession(42);
        for (var cursor : List.of("-1", "abc", "9223372036854775808")) {
            mvc.perform(get(STREAM).session(session).accept(MediaType.TEXT_EVENT_STREAM).header("Last-Event-ID", cursor))
                    .andExpect(status().isBadRequest());
        }
    }

    private void commitNotifications(long eventId) {
        new TransactionTemplate(new TestTransactionManager())
                .executeWithoutResult(status -> events.publishEvent(new NotificationsSaved(eventId)));
    }

    private static class TestTransactionManager extends AbstractPlatformTransactionManager {
        @Override protected Object doGetTransaction() { return new Object(); }
        @Override protected void doBegin(Object transaction, TransactionDefinition definition) { }
        @Override protected void doCommit(DefaultTransactionStatus status) { }
        @Override protected void doRollback(DefaultTransactionStatus status) { }
    }

    private MvcResult open(MockHttpSession session) throws Exception {
        return open(session, null);
    }

    private MvcResult open(MockHttpSession session, String cursor) throws Exception {
        var requestBuilder = get(STREAM).session(session).accept(MediaType.TEXT_EVENT_STREAM);
        if (cursor != null) {
            requestBuilder.header("Last-Event-ID", cursor);
        }
        return mvc.perform(requestBuilder)
                .andExpect(status().isOk())
                .andExpect(request().asyncStarted())
                .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_EVENT_STREAM))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andReturn();
    }

    private MockHttpSession memberSession(long memberId) {
        var session = new MockHttpSession();
        when(members.existsByIdAndAuthVersionAndStatus(memberId, 0, "ACTIVE")).thenReturn(true);
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                new MemberSessionPrincipal(memberId, 0), null, List.of()));
        session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        return session;
    }
}
