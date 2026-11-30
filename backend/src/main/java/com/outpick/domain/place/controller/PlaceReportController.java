package com.outpick.domain.place.controller;

import com.outpick.domain.member.security.MemberSessionPrincipal;
import com.outpick.domain.place.dto.PlaceReportResponse;
import com.outpick.domain.place.service.PlaceReportService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
public class PlaceReportController {
    private final PlaceReportService reports;

    @PostMapping("/places/{placeId}/reports")
    @ResponseStatus(HttpStatus.CREATED)
    public PlaceReportResponse create(@AuthenticationPrincipal MemberSessionPrincipal member,
                                      @PathVariable @Positive long placeId, @Valid @RequestBody CreateRequest request) {
        return reports.create(member.memberId(), placeId, request.reason());
    }

    @GetMapping("/members/me/place-reports")
    public PlaceReportResponse.Page list(@AuthenticationPrincipal MemberSessionPrincipal member,
                                         @RequestParam(defaultValue = "0") @Min(0) @Max(1_000_000) int page,
                                         @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return reports.list(member.memberId(), page, size);
    }

    @GetMapping("/members/me/place-reports/{reportId}")
    public PlaceReportResponse detail(@AuthenticationPrincipal MemberSessionPrincipal member,
                                      @PathVariable @Positive long reportId) {
        return reports.detail(member.memberId(), reportId);
    }

    public record CreateRequest(@NotBlank @Size(max = 2000) String reason) {
        public CreateRequest {
            reason = reason == null ? null : reason.strip();
        }
    }
}
