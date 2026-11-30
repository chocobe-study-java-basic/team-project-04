package com.outpick.domain.place.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.Getter;

@Entity
@Table(name = "correction_request")
@Getter
public class PlaceReport {
    public enum Status { PENDING, APPROVED, REJECTED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "correction_request_id")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "place_id", nullable = false)
    private Place place;

    @Column(name = "requester_id")
    private Long requesterId;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String reason;

    @Enumerated(EnumType.STRING)
    @Column(name = "process_status", nullable = false, length = 20)
    private Status status = Status.PENDING;

    @Column(name = "process_result_memo", columnDefinition = "TEXT")
    private String resolutionReason;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    protected PlaceReport() {}

    public PlaceReport(Place place, long requesterId, String reason, LocalDateTime createdAt) {
        this.place = place;
        this.requesterId = requesterId;
        this.reason = reason;
        this.createdAt = createdAt;
    }
}
