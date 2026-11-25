package com.outpick.domain.place.dto;

import com.outpick.domain.place.entity.Place;
import com.outpick.domain.place.entity.SourceRecord;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

public record AdminPlaceDetailResponse(Long id, String name, String nameAlias, String address, String status,
                                       Long regionId, String regionName, BigDecimal latitude, BigDecimal longitude,
                                       String description, String homepage, List<PlaceActivityResponse> activities,
                                       List<Source> sources) {
    public AdminPlaceDetailResponse {
        activities = List.copyOf(activities);
        sources = List.copyOf(sources);
    }

    public static AdminPlaceDetailResponse from(Place place, List<PlaceActivityResponse> activities,
                                                List<PlaceSourceResponse> sources, Set<Long> noticeSourceIds) {
        var region = place.getRegion();
        return new AdminPlaceDetailResponse(place.getId(), place.getName(), place.getNameAlias(), place.getAddress(),
                place.getPublishStatus().name(), region.getId(), region.getName(), place.getLatitude(),
                place.getLongitude(), place.getIntroduce(), place.getHomepage(), activities,
                sources.stream().map(source -> Source.from(source, noticeSourceIds)).toList());
    }

    public enum SourceManagement { EDITABLE, NOTICE_LINKED, NOT_PLACE_VERIFICATION }

    public record Source(Long sourceRecordId, String type, String url, String verifiedFields,
                         LocalDateTime originUpdatedAt, LocalDateTime verifiedAt, SourceManagement management) {
        private static Source from(PlaceSourceResponse source, Set<Long> noticeSourceIds) {
            SourceManagement management = SourceManagement.EDITABLE;
            if (noticeSourceIds.contains(source.sourceRecordId())) {
                management = SourceManagement.NOTICE_LINKED;
            } else if (!SourceRecord.isPlaceVerification(source.type(), source.verifiedFields(), source.verifiedAt())) {
                management = SourceManagement.NOT_PLACE_VERIFICATION;
            }
            return new Source(source.sourceRecordId(), source.type(), source.url(), source.verifiedFields(),
                    source.originUpdatedAt(), source.verifiedAt(), management);
        }
    }
}
