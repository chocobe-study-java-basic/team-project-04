package com.outpick.domain.place.repository;

import com.outpick.domain.place.entity.SourceRecord;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface SourceRecordRepository extends JpaRepository<SourceRecord, Long> {
    Optional<SourceRecord> findByIdAndPlaceId(long id, long placeId);
    List<SourceRecord> findAllByPlaceIdAndVerifierIdAndVerifiedAt(long placeId, long verifierId, LocalDateTime verifiedAt);
}
