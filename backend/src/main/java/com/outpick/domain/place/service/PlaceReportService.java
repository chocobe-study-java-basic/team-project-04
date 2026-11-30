package com.outpick.domain.place.service;

import com.outpick.domain.place.dto.PlaceReportResponse;
import com.outpick.domain.place.entity.PlacePublishStatus;
import com.outpick.domain.place.entity.PlaceReport;
import com.outpick.domain.place.exception.PlaceErrorCode;
import com.outpick.domain.place.repository.PlaceReportRepository;
import com.outpick.domain.place.repository.PlaceRepository;
import com.outpick.global.error.BusinessException;
import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class PlaceReportService {
    private final PlaceRepository places;
    private final PlaceReportRepository reports;

    /** 공개 상태를 확인하고 제보만 저장합니다. 장소 공개 상태 변경과 같은 행 잠금을 사용합니다. */
    @Transactional
    public PlaceReportResponse create(long memberId, long placeId, String reason) {
        var place = places.findLockedById(placeId)
                .filter(candidate -> candidate.getPublishStatus() == PlacePublishStatus.PUBLISHED)
                .orElseThrow(() -> new BusinessException(PlaceErrorCode.PLACE_NOT_FOUND.getErrorCode()));
        return PlaceReportResponse.from(reports.save(new PlaceReport(place, memberId, reason, LocalDateTime.now())));
    }

    public PlaceReportResponse.Page list(long memberId, int page, int size) {
        var result = reports.findByRequesterIdOrderByIdDesc(memberId, PageRequest.of(page, size))
                .map(PlaceReportResponse::from);
        return new PlaceReportResponse.Page(result.getContent(), page, size, result.getTotalElements());
    }

    public PlaceReportResponse detail(long memberId, long reportId) {
        return reports.findByIdAndRequesterId(reportId, memberId).map(PlaceReportResponse::from)
                .orElseThrow(() -> new BusinessException(PlaceErrorCode.PLACE_REPORT_NOT_FOUND.getErrorCode()));
    }
}
