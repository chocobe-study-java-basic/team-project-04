package com.outpick.domain.place.controller;

import com.outpick.domain.member.security.MemberSessionPrincipal;
import com.outpick.domain.place.dto.PlaceReportResolutionRequest;
import com.outpick.domain.place.dto.PlaceReportResponse;
import com.outpick.domain.place.entity.PlaceReport;
import com.outpick.domain.place.service.PlaceReportService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/admin/place-reports")
@RequiredArgsConstructor
public class AdminPlaceReportController {
    private final PlaceReportService reports;

    @GetMapping
    public PlaceReportResponse.Page list(@AuthenticationPrincipal MemberSessionPrincipal member,
                                         @RequestParam(required = false) PlaceReport.Status status,
                                         @RequestParam(defaultValue = "0") @Min(0) @Max(1_000_000) int page,
                                         @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return reports.adminList(member.memberId(), status, page, size);
    }

    @GetMapping("/{reportId}")
    public PlaceReportResponse.AdminDetail detail(@AuthenticationPrincipal MemberSessionPrincipal member,
                                                 @PathVariable @Positive long reportId) {
        return reports.adminDetail(member.memberId(), reportId);
    }

    @PatchMapping("/{reportId}/resolution")
    public PlaceReportResponse resolve(@AuthenticationPrincipal MemberSessionPrincipal member,
                                       @PathVariable @Positive long reportId,
                                       @Valid @RequestBody PlaceReportResolutionRequest request) {
        return reports.resolve(member.memberId(), reportId, request);
    }
}
