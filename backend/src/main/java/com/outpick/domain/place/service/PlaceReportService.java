package com.outpick.domain.place.service;

import com.outpick.domain.member.entity.MemberRole;
import com.outpick.domain.member.service.MemberService;
import com.outpick.domain.place.dto.PlaceReportResolutionRequest;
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
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class PlaceReportService {
    private final MemberService members;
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

    public PlaceReportResponse.Page adminList(long memberId, PlaceReport.Status status, int page, int size) {
        requireAdmin(memberId);
        var pageable = PageRequest.of(page, size);
        var result = status == null ? reports.findAllByOrderByIdDesc(pageable) : reports.findByStatusOrderByIdDesc(status, pageable);
        return new PlaceReportResponse.Page(result.map(PlaceReportResponse::from).getContent(), page, size, result.getTotalElements());
    }

    public PlaceReportResponse.AdminDetail adminDetail(long memberId, long reportId) {
        requireAdmin(memberId);
        return reports.findById(reportId).map(PlaceReportResponse.AdminDetail::from)
                .orElseThrow(() -> new BusinessException(PlaceErrorCode.PLACE_REPORT_NOT_FOUND.getErrorCode()));
    }

    /** 제보를 잠가 중복 처리를 막고, 반영할 때 장소도 잠가 변경을 같은 트랜잭션에서 저장합니다. */
    @Transactional
    public PlaceReportResponse resolve(long memberId, long reportId, PlaceReportResolutionRequest request) {
        requireAdmin(memberId);
        var report = reports.findLockedById(reportId)
                .orElseThrow(() -> new BusinessException(PlaceErrorCode.PLACE_REPORT_NOT_FOUND.getErrorCode()));
        boolean approved = request.result() == PlaceReportResolutionRequest.Result.APPROVED;
        report.resolve(memberId, approved, request.reason());
        if (approved) {
            var place = places.findLockedById(report.getPlace().getId())
                    .orElseThrow(() -> new BusinessException(PlaceErrorCode.PLACE_NOT_FOUND.getErrorCode()));
            var changes = request.changes();
            String description = changes.description();
            place.updateBasicInfo(changes.name() == null ? place.getName() : changes.name(),
                    description == null ? place.getIntroduce() : description.isEmpty() ? null : description,
                    changes.address() == null ? place.getAddress() : changes.address());
        }
        return PlaceReportResponse.from(report);
    }

    private void requireAdmin(long memberId) {
        if (members.findActiveMember(memberId).getRole() != MemberRole.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "운영자만 이용할 수 있습니다.");
        }
    }
}
