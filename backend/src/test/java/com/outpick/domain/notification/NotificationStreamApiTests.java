package com.outpick.domain.notification;

import com.outpick.domain.member.repository.MemberRepository;
import com.outpick.domain.member.security.MemberSessionPrincipal;
import com.outpick.domain.notification.controller.NotificationController;
import com.outpick.domain.notification.repository.NotificationStore;
import com.outpick.domain.notification.service.NotificationInboxService;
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

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(NotificationController.class)
@Import({WebConfig.class, SecurityConfig.class, NotificationStreamService.class,
        NotificationStreamApiTests.MvcSecurity.class})
class NotificationStreamApiTests {
    private static final String STREAM = "/api/v1/members/me/notifications/stream";

    @Autowired MockMvc mvc;
    @Autowired NotificationStreamService streams;
    @MockitoBean MemberRepository members;
    @MockitoBean NotificationInboxService inbox;
    @MockitoBean NotificationStore store;

    @TestConfiguration(proxyBeanMethods = false)
    @EnableWebSecurity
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
            assertThat(secondTab.getResponse().getContentAsString()).contains(":heartbeat\n");
            assertThat(otherSessionTab.getResponse().getContentAsString()).contains(":heartbeat\n");

            streams.sessionDestroyed(new HttpSessionEvent(firstSession));
            assertThat(secondTab.getAsyncResult(1000)).isNull();
            assertThat(otherSessionTab.getRequest().isAsyncStarted()).isTrue();
            String closedBody = secondTab.getResponse().getContentAsString();

            streams.sendHeartbeat();
            assertThat(secondTab.getResponse().getContentAsString()).isEqualTo(closedBody);
            assertThat(otherSessionTab.getResponse().getContentAsString().split(":heartbeat", -1)).hasSize(3);
        } finally {
            streams.sessionDestroyed(new HttpSessionEvent(firstSession));
            streams.sessionDestroyed(new HttpSessionEvent(secondSession));
        }
    }

    private MvcResult open(MockHttpSession session) throws Exception {
        return mvc.perform(get(STREAM).session(session).accept(MediaType.TEXT_EVENT_STREAM))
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
