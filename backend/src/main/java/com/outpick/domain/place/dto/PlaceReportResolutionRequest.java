package com.outpick.domain.place.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record PlaceReportResolutionRequest(@NotNull Result result, @NotBlank @Size(max = 2000) String reason,
                                           @Valid Changes changes) {
    public enum Result { APPROVED, REJECTED }

    public PlaceReportResolutionRequest {
        reason = reason == null ? null : reason.strip();
    }

    @Schema(hidden = true)
    @AssertTrue(message = "반영할 변경값을 입력해 주세요. 반려할 때는 변경값을 보낼 수 없습니다.")
    public boolean isChangesValid() {
        if (result == null) return true;
        return switch (result) {
            case APPROVED -> changes != null && (changes.name() != null || changes.address() != null || changes.description() != null);
            case REJECTED -> changes == null;
        };
    }

    public record Changes(@Size(min = 1, max = 50) String name, @Size(min = 1, max = 100) String address,
                          @Size(max = 2000) String description) {
        public Changes {
            name = name == null ? null : name.strip();
            address = address == null ? null : address.strip();
            description = description == null ? null : description.strip();
        }
    }
}
