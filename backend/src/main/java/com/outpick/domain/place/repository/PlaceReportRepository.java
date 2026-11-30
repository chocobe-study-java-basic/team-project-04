package com.outpick.domain.place.repository;

import com.outpick.domain.place.entity.PlaceReport;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PlaceReportRepository extends JpaRepository<PlaceReport, Long> {
    @EntityGraph(attributePaths = "place")
    Page<PlaceReport> findByRequesterIdOrderByIdDesc(long requesterId, Pageable pageable);

    @EntityGraph(attributePaths = "place")
    Optional<PlaceReport> findByIdAndRequesterId(long id, long requesterId);
}
