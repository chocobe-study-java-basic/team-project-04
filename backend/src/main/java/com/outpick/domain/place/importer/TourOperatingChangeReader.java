package com.outpick.domain.place.importer;

import com.outpick.domain.place.entity.PlacePublishStatus;
import com.outpick.domain.place.service.PlaceFilterService;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.util.List;
import java.util.Map;

@RequiredArgsConstructor
class TourOperatingChangeReader {
    private final NamedParameterJdbcTemplate jdbc;

    long findScheduledCursor() {
        return jdbc.getJdbcOperations()
                .queryForObject("SELECT after_place_id FROM tour_operating_scan_progress WHERE scan_id = 1", Long.class);
    }

    void updateScheduledCursor(long afterPlaceId) {
        jdbc.update("UPDATE tour_operating_scan_progress SET after_place_id = :afterPlaceId WHERE scan_id = 1",
                Map.of("afterPlaceId", afterPlaceId));
    }

    List<TourOperatingChangeReport.Baseline> findPublishedAfter(long afterPlaceId, int limit) {
        return jdbc.query("""
                SELECT p.place_id, p.name, o.source_url, o.operating_hours, o.rest_days, o.contact_phone,
                       o.opening_period, o.fee_info, i.content_id
                FROM place_operating_info o
                JOIN place p ON p.place_id = o.place_id
                JOIN tour_api_import i ON i.content_id = o.source_content_id AND i.place_id = p.place_id
                WHERE p.publish_status = :published AND p.place_id > :afterPlaceId AND o.source_url IS NOT NULL
                  AND NOT EXISTS (SELECT 1 FROM place_duplicate_alias d WHERE d.duplicate_place_id = p.place_id)
                  AND EXISTS (
                    SELECT 1 FROM place_activity a
                    JOIN activity_type t ON t.activity_type_id = a.activity_type_id
                    JOIN activity_category c ON c.activity_category_id = t.activity_category_id
                    WHERE a.place_id = p.place_id AND t.name IN (:types) AND c.name IN (:categories)
                  )
                ORDER BY p.place_id
                LIMIT :limit
                """, Map.of("published", PlacePublishStatus.PUBLISHED.getCode(), "afterPlaceId", afterPlaceId, "limit", limit,
                "types", PlaceFilterService.PUBLIC_ACTIVITY_TYPES, "categories", PlaceFilterService.PUBLIC_CATEGORIES),
                (row, index) -> new TourOperatingChangeReport.Baseline(
                row.getLong("place_id"), row.getString("name"), row.getString("source_url"),
                new TourOperatingSnapshot(row.getString("content_id"), row.getString("operating_hours"),
                        row.getString("rest_days"), row.getString("contact_phone"),
                        row.getString("opening_period"), row.getString("fee_info"))));
    }
}
