package com.outpick.domain.notification.controller;

import com.outpick.domain.member.security.MemberSessionPrincipal;
import com.outpick.domain.notification.dto.NotificationBulkReadResponse;
import com.outpick.domain.notification.dto.NotificationPageResponse;
import com.outpick.domain.notification.dto.NotificationReadResponse;
import com.outpick.domain.notification.dto.NotificationUnreadStatusResponse;
import com.outpick.domain.notification.service.NotificationInboxService;
import com.outpick.domain.notification.service.NotificationStreamService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/members/me/notifications")
@RequiredArgsConstructor
public class NotificationController {
    private final NotificationInboxService notificationInboxService;
    private final NotificationStreamService notificationStreamService;

    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<SseEmitter> openMyNotificationStream(Authentication authentication,
                                                                HttpServletRequest request) {
        var session = request.getSession(false);
        if (session == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        var principal = (MemberSessionPrincipal) authentication.getPrincipal();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(notificationStreamService.open(principal.memberId(), session, lastNotificationId(request)));
    }

    private Long lastNotificationId(HttpServletRequest request) {
        var value = request.getHeader("Last-Event-ID");
        if (value == null) {
            return null;
        }
        if (value.matches("[0-9]{1,19}")) {
            try {
                return Long.parseLong(value);
            } catch (NumberFormatException exception) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "유효하지 않은 마지막 알림 ID입니다.", exception);
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "유효하지 않은 마지막 알림 ID입니다.");
    }

    @GetMapping
    public NotificationPageResponse findMyNotifications(
            @RequestParam(defaultValue = "0") @Min(0) @Max(1_000_000) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size,
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            Authentication authentication) {
        var principal = (MemberSessionPrincipal) authentication.getPrincipal();
        return notificationInboxService.findMyNotifications(principal.memberId(), page, size, unreadOnly);
    }

    @PatchMapping("/{notificationId}/read")
    public NotificationReadResponse markMyNotificationRead(
            @PathVariable @Positive long notificationId, Authentication authentication) {
        var principal = (MemberSessionPrincipal) authentication.getPrincipal();
        return notificationInboxService.markMyNotificationRead(principal.memberId(), notificationId);
    }

    @PatchMapping("/read-all")
    public NotificationBulkReadResponse markAllMyNotificationsRead(Authentication authentication) {
        var principal = (MemberSessionPrincipal) authentication.getPrincipal();
        return notificationInboxService.markAllMyNotificationsRead(principal.memberId());
    }

    @GetMapping("/unread-status")
    public NotificationUnreadStatusResponse getMyUnreadStatus(Authentication authentication) {
        var principal = (MemberSessionPrincipal) authentication.getPrincipal();
        return notificationInboxService.getMyUnreadStatus(principal.memberId());
    }
}
