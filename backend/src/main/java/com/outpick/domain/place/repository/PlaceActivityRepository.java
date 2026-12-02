package com.outpick.domain.place.repository;

import com.outpick.domain.place.entity.ActivityType;
import com.outpick.domain.place.entity.Place;
import com.outpick.domain.place.entity.PlaceActivity;
import com.outpick.domain.place.entity.PlaceActivitySeason;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Repository
@RequiredArgsConstructor
public class PlaceActivityRepository {
    private final EntityManager entityManager;

    public List<PlaceActivity> findActivities(long placeId) {
        return entityManager.createQuery("""
                select a from PlaceActivity a join fetch a.activityType
                where a.place.id = :id order by a.id
                """, PlaceActivity.class).setParameter("id", placeId).getResultList();
    }

    public List<PlaceActivitySeason> findSeasons(long placeId) {
        return entityManager.createQuery("""
                select s from PlaceActivitySeason s where s.placeActivity.place.id = :id
                order by s.placeActivity.id, s.season
                """, PlaceActivitySeason.class).setParameter("id", placeId).getResultList();
    }

    public Map<Long, ActivityType> findTypes(List<Long> ids) {
        if (ids.isEmpty()) return Map.of();
        return entityManager.createQuery("select t from ActivityType t where t.id in :ids", ActivityType.class)
                .setParameter("ids", ids).getResultList().stream()
                .collect(Collectors.toMap(ActivityType::getId, Function.identity()));
    }

    /** 유지하는 종목과 시즌의 ID를 보존하고, 빠진 종목은 시즌을 먼저 지운 뒤 제거합니다. */
    public void replaceSelections(Place place, List<Selection> selections) {
        var existing = findActivities(place.getId()).stream()
                .collect(Collectors.toMap(activity -> activity.getActivityType().getId(), Function.identity()));
        var seasonsByActivity = findSeasons(place.getId()).stream()
                .collect(Collectors.groupingBy(season -> season.getPlaceActivity().getId()));

        for (var selection : selections) {
            var activity = existing.remove(selection.type().getId());
            if (activity == null) {
                activity = new PlaceActivity(place, selection.type(), selection.environmentType());
                entityManager.persist(activity);
            } else {
                activity.changeEnvironmentType(selection.environmentType());
            }
            var remainingSeasons = new HashSet<>(selection.seasons());
            for (var season : seasonsByActivity.getOrDefault(activity.getId(), List.of())) {
                if (!remainingSeasons.remove(season.getSeason())) {
                    entityManager.remove(season);
                }
            }
            for (var season : remainingSeasons) {
                entityManager.persist(new PlaceActivitySeason(activity, season));
            }
        }

        for (var removed : existing.values()) {
            seasonsByActivity.getOrDefault(removed.getId(), List.of()).forEach(entityManager::remove);
            entityManager.remove(removed);
        }
    }

    public record Selection(ActivityType type, String environmentType, List<String> seasons) {}
}
