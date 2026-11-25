package com.outpick.domain.place.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import org.hibernate.validator.constraints.URL;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

public record AdminPlaceUpdateRequest(
        @Valid BasicInfo basicInfo,
        List<@NotNull @Valid Activity> activities,
        @Valid Source source
) {
    @Schema(hidden = true)
    @AssertTrue(message = "수정할 기본 정보, 종목 또는 확인 출처를 입력해 주세요.")
    public boolean isUpdatePresent() {
        return basicInfo != null || activities != null || source != null;
    }

    @Schema(hidden = true)
    @AssertTrue(message = "같은 종목을 중복으로 등록할 수 없습니다.")
    public boolean isActivityListUnique() {
        if (activities == null) return true;
        var ids = new HashSet<Long>();
        return activities.stream().allMatch(activity -> activity == null || ids.add(activity.activityTypeId()));
    }

    public record BasicInfo(
            @NotNull @Positive Long regionId,
            @Size(max = 50) String name,
            @Size(max = 50) String nameAlias,
            @Size(max = 100) String address,
            @Size(max = 2000) String description,
            @DecimalMin("-90") @DecimalMax("90") @Digits(integer = 3, fraction = 7) BigDecimal latitude,
            @DecimalMin("-180") @DecimalMax("180") @Digits(integer = 3, fraction = 7) BigDecimal longitude,
            @Size(max = 100) @URL(regexp = "(?i)https?://.+") String homepage
    ) {
        public BasicInfo {
            name = normalize(name);
            nameAlias = normalize(nameAlias);
            address = normalize(address);
            description = normalize(description);
            homepage = normalize(homepage);
        }

        private static String normalize(String value) {
            return value == null || value.isBlank() ? null : value.strip();
        }
    }

    public record Activity(
            @NotNull @Positive Long activityTypeId,
            @Pattern(regexp = "INDOOR|OUTDOOR|MIXED") String environmentType,
            @NotNull List<@NotNull @Pattern(regexp = "SPRING|SUMMER|AUTUMN|WINTER") String> seasons
    ) {
        @Schema(hidden = true)
        @AssertTrue(message = "한 종목에 같은 시즌을 중복으로 등록할 수 없습니다.")
        public boolean isSeasonListUnique() {
            return seasons == null || new HashSet<>(seasons).size() == seasons.size();
        }
    }

    public record Source(
            @NotBlank @Size(max = 100)
            @URL(regexp = "(?i)https?://.+", message = "출처 URL은 HTTP 또는 HTTPS 주소여야 합니다.") String url,
            @NotEmpty List<@NotNull @Pattern(regexp = "name|nameAlias|region|address|coordinates|description|homepage|activities|environmentType|seasons") String> verifiedFields,
            @NotNull LocalDate verifiedOn
    ) {
        public Source {
            url = url == null ? null : url.strip();
        }

        @Schema(hidden = true)
        @AssertTrue(message = "출처 확인일은 1000년부터 입력할 수 있습니다.")
        public boolean isVerifiedOnInDatabaseRange() {
            return verifiedOn == null || (verifiedOn.getYear() >= 1000 && verifiedOn.getYear() <= 9999);
        }

        @Schema(hidden = true)
        @AssertTrue(message = "한 출처에서 확인한 항목은 합쳐서 50자까지 저장할 수 있습니다.")
        public boolean isVerifiedFieldsLengthValid() {
            return verifiedFields == null || verifiedFields.stream().anyMatch(Objects::isNull)
                    || verifiedFieldsValue().length() <= 50;
        }

        public String verifiedFieldsValue() {
            return verifiedFields.stream().distinct().sorted().collect(Collectors.joining(","));
        }
    }
}
