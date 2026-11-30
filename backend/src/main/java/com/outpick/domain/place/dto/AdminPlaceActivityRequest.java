package com.outpick.domain.place.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;

import java.util.HashSet;
import java.util.List;

public record AdminPlaceActivityRequest(
        @NotNull @Positive Long activityTypeId,
        @Pattern(regexp = "INDOOR|OUTDOOR|MIXED") String environmentType,
        @NotNull List<@NotNull @Pattern(regexp = "SPRING|SUMMER|AUTUMN|WINTER") String> seasons
) {
    @Schema(hidden = true)
    @AssertTrue(message = "한 종목에 같은 시즌을 중복으로 등록할 수 없습니다.")
    public boolean isSeasonListUnique() {
        return seasons == null || new HashSet<>(seasons).size() == seasons.size();
    }

    static boolean hasUniqueTypes(List<AdminPlaceActivityRequest> activities) {
        if (activities == null) return true;
        var ids = new HashSet<Long>();
        return activities.stream().allMatch(activity -> activity == null || ids.add(activity.activityTypeId()));
    }
}
