package com.outpick.domain.place.dto;

import java.util.List;

public record AdminPlaceEditOptions(List<RegionOption> regions, List<ActivityOption> activities) {
    public record RegionOption(Long id, String name, String parentName) {}

    public record ActivityOption(Long id, String name, String categoryName) {}
}
