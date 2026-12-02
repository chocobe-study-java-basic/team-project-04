package com.outpick.domain.place.dto;

import com.outpick.domain.place.entity.PlaceReport;
import java.time.LocalDateTime;
import java.util.List;

public record PlaceReportResponse(Long id, Long placeId, String placeName, String reason,
                                  PlaceReport.Status status, String resolutionReason, LocalDateTime createdAt) {
    public static PlaceReportResponse from(PlaceReport report) {
        var place = report.getPlace();
        return new PlaceReportResponse(report.getId(), place.getId(), place.getName(), report.getReason(),
                report.getStatus(), report.getResolutionReason(), report.getCreatedAt());
    }

    public record AdminDetail(PlaceReportResponse report, String address, String description, Long processorId) {
        public static AdminDetail from(PlaceReport report) {
            var place = report.getPlace();
            return new AdminDetail(PlaceReportResponse.from(report), place.getAddress(), place.getIntroduce(),
                    report.getProcessorId());
        }
    }

    public record Page(List<PlaceReportResponse> items, int page, int size, long totalElements) {}
}
