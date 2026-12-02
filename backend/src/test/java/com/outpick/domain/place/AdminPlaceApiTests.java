package com.outpick.domain.place;

import com.jayway.jsonpath.JsonPath;
import com.outpick.domain.member.AuthTestClient;
import com.outpick.domain.place.entity.ActivityCategory;
import com.outpick.domain.place.entity.ActivityType;
import com.outpick.domain.place.entity.Place;
import com.outpick.domain.place.entity.PlaceActivity;
import com.outpick.domain.place.entity.PlaceActivitySeason;
import com.outpick.domain.place.entity.PlaceNotice;
import com.outpick.domain.place.entity.PlacePublishStatus;
import com.outpick.domain.place.entity.Region;
import com.outpick.domain.place.entity.SourceRecord;
import com.outpick.domain.place.repository.PlaceNoticeRepository;
import com.outpick.domain.place.repository.PlaceRepository;
import com.outpick.domain.place.repository.RegionRepository;
import com.outpick.domain.place.repository.SourceRecordRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.context.transaction.TestTransaction;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "spring.jpa.hibernate.ddl-auto=validate")
@AutoConfigureMockMvc
@Import(AdminPlaceApiTests.TestTime.class)
@Testcontainers
@Transactional
class AdminPlaceApiTests {
    private static final LocalDateTime PUBLISHED_AT = LocalDateTime.parse("2026-11-24T10:00:00.123456");

    @TestConfiguration(proxyBeanMethods = false)
    static class TestTime {
        @Bean
        @Primary
        Clock fixedPlaceClock() {
            var seoul = ZoneId.of("Asia/Seoul");
            return Clock.fixed(PUBLISHED_AT.atZone(seoul).toInstant(), seoul);
        }
    }

    @Container @ServiceConnection
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4.13");

    @Autowired MockMvc mvc;
    @Autowired RegionRepository regions;
    @Autowired PlaceRepository places;
    @Autowired PlaceNoticeRepository notices;
    @Autowired SourceRecordRepository sources;
    @Autowired EntityManager entityManager;
    @Autowired JdbcTemplate jdbc;

    @Test
    @DisplayName("스노클링 입수 미확인 후보는 운영자에게만 검수 대기로 표시한다")
    void snorkelingCandidatesAreAdminOnly() throws Exception {
        long existingCandidateCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM place_import_candidate WHERE category_name='스노클링'", Long.class);
        jdbc.update("""
                INSERT INTO place_import_candidate(candidate_id, category_name, facility_name,
                    review_status, recommendable, raw_evidence)
                VALUES ('snorkeling-admin-test', '스노클링', '검수 대기 해변', 'PENDING', false, '{}')
                """);
        mvc.perform(get("/api/v1/admin/place-candidates/snorkeling"))
                .andExpect(status().isUnauthorized());
        var admin = login("admin@example.com", "12341234");
        boolean candidateFound = false;
        for (int page = 0; page * 50 < existingCandidateCount + 1; page++) {
            var response = mvc.perform(get("/api/v1/admin/place-candidates/snorkeling").cookie(admin.cookies())
                            .param("page", String.valueOf(page)).param("size", "50"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(existingCandidateCount + 1))
                    .andReturn().getResponse().getContentAsString();
            List<String> candidateIds = JsonPath.read(response, "$.items[*].candidateId");
            int itemIndex = candidateIds.indexOf("snorkeling-admin-test");
            if (itemIndex >= 0) {
                assertThat(JsonPath.<String>read(response, "$.items[" + itemIndex + "].facilityName"))
                        .isEqualTo("검수 대기 해변");
                assertThat(JsonPath.<String>read(response, "$.items[" + itemIndex + "].reviewStatus"))
                        .isEqualTo("PENDING");
                assertThat(JsonPath.<Boolean>read(response, "$.items[" + itemIndex + "].recommendable"))
                        .isFalse();
                candidateFound = true;
                break;
            }
        }
        assertThat(candidateFound).isTrue();
    }

    @Test
    @DisplayName("가격 검증에는 출처와 확인일이 필요하고 검증 전 가격은 공개되지 않는다")
    void evidenceReviewRequiresSource() throws Exception {
        var region = regions.saveAndFlush(Region.builder().code("EVIDENCE-REGION").name("검수 지역").build());
        var place = places.saveAndFlush(Place.builder().region(region).name("검수 장소")
                .publishStatus(PlacePublishStatus.PUBLISHED).build());
        jdbc.update("""
                INSERT INTO place_price(place_id,price_kind,price_basis,amount_krw,source_kind,verification_status)
                VALUES (?,'ADMISSION','NORMAL',12000,'TOUR_API','NEEDS_REVIEW')
                """,place.getId());
        long priceId=jdbc.queryForObject("SELECT MAX(price_id) FROM place_price WHERE place_id=?",Long.class,place.getId());
        var admin=login("admin@example.com","12341234");
        mvc.perform(get("/api/v1/admin/places/{id}/evidence",place.getId()).cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.prices[0].status").value("NEEDS_REVIEW"));
        mvc.perform(patch("/api/v1/admin/places/{id}/prices/{priceId}/review",place.getId(),priceId)
                .cookie(admin.cookies()).header(admin.header(),admin.token()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"VERIFIED\"}"))
                .andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT verification_status FROM place_price WHERE price_id=?",String.class,priceId))
                .isEqualTo("NEEDS_REVIEW");
        jdbc.update("UPDATE place_price SET source_url='https://example.com/price',checked_at='2026-11-24 09:00:00' WHERE price_id=?",priceId);
        mvc.perform(patch("/api/v1/admin/places/{id}/prices/{priceId}/review",place.getId(),priceId)
                .cookie(admin.cookies()).header(admin.header(),admin.token()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"VERIFIED\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/admin/places/{id}/evidence",place.getId()).cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.prices[0].status").value("VERIFIED"));
    }

    @Test
    @DisplayName("입수 허용 사실은 공식 출처와 적용 기간 없이는 검증할 수 없다")
    void snorkelingPermissionNeedsOfficialValidity() throws Exception {
        var region=regions.saveAndFlush(Region.builder().code("SAFETY-REGION").name("안전 검수 지역").build());
        var place=places.saveAndFlush(Place.builder().region(region).name("안전 검수 장소").build());
        jdbc.update("""
                INSERT INTO place_detail_fact(place_id,field_key,value_json,source_kind,source_url,checked_at)
                VALUES (?,'snorkelingSafety','{"entryStatus":"ALLOWED"}','TOUR_API',
                        'https://example.com/safety','2026-11-24 09:00:00')
                """,place.getId());
        long factId=jdbc.queryForObject("SELECT MAX(fact_id) FROM place_detail_fact WHERE place_id=?",Long.class,place.getId());
        var admin=login("admin@example.com","12341234");
        mvc.perform(patch("/api/v1/admin/places/{id}/facts/{factId}/review",place.getId(),factId)
                .cookie(admin.cookies()).header(admin.header(),admin.token()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"VERIFIED\"}"))
                .andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT verification_status FROM place_detail_fact WHERE fact_id=?",String.class,factId))
                .isEqualTo("NEEDS_REVIEW");
    }

    @Test
    @DisplayName("가격과 안전정보를 추가하면 공개되지 않는 검수 후보로 저장한다")
    void adminCreatesEvidenceAsPending() throws Exception {
        var region=regions.saveAndFlush(Region.builder().code("DRAFT-EVIDENCE").name("후보 지역").build());
        var place=places.saveAndFlush(Place.builder().region(region).name("후보 장소").build());
        var admin=login("admin@example.com","12341234");
        mvc.perform(post("/api/v1/admin/places/{id}/prices",place.getId()).cookie(admin.cookies())
                .header(admin.header(),admin.token()).contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"priceKind":"ADMISSION","ticketName":"종일권","amountKrw":12000,
                         "freeOfCharge":false,"sourceKind":"OFFICIAL_WEBSITE",
                         "sourceUrl":"https://example.com/price","checkedAt":"2026-11-24T09:00:00"}
                        """))
                .andExpect(status().isCreated());
        mvc.perform(post("/api/v1/admin/places/{id}/facts",place.getId()).cookie(admin.cookies())
                .header(admin.header(),admin.token()).contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"fieldKey":"snorkelingSafety","valueJson":"{\\\"entryStatus\\\":\\\"UNKNOWN\\\"}",
                         "sourceKind":"OFFICIAL_WEBSITE","sourceUrl":"https://example.com/safety",
                         "checkedAt":"2026-11-24T09:00:00"}
                        """))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/v1/admin/places/{id}/evidence",place.getId()).cookie(admin.cookies()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prices[0].status").value("NEEDS_REVIEW"))
                .andExpect(jsonPath("$.facts[0].status").value("NEEDS_REVIEW"));
    }

    @Test
    @DisplayName("운영자는 장소 정보를 수정할 수 있고 검증 근거가 없는 장소는 공개할 수 없다")
    void adminEditsPlaceButCannotPublishWithoutEvidence() throws Exception {
        var region=regions.saveAndFlush(Region.builder().code("EDIT-REGION").name("수정 지역").build());
        var place=places.saveAndFlush(Place.builder().region(region).name("수정 전").build());
        var admin=login("admin@example.com","12341234");
        mvc.perform(patch("/api/v1/admin/places/{id}",place.getId()).cookie(admin.cookies())
                .header(admin.header(),admin.token()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"수정 후\",\"address\":\"확인한 주소\",\"description\":\"소개\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("수정 후"));
        mvc.perform(patch("/api/v1/admin/places/{id}/visibility",place.getId()).cookie(admin.cookies())
                .header(admin.header(),admin.token()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"PUBLISHED\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/places/{id}",place.getId())).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("운영자가 등록한 장소 초안은 운영자 상세에서만 조회할 수 있다")
    void adminCreatesPrivateDraft() throws Exception {
        long regionId = regions.saveAndFlush(Region.builder().code("ADMIN-TEST").name("관리자 테스트 지역").build()).getId();
        var admin = login("admin@example.com", "12341234");

        var created = mvc.perform(post("/api/v1/admin/places").cookie(admin.cookies())
                        .header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"regionId":%d,"name":"관리자 등록 장소","address":"테스트 주소",
                                 "description":"검토 전 초안","latitude":37.5,"longitude":127.1}
                                """.formatted(regionId)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("DRAFT")).andReturn();
        Number placeId = JsonPath.parse(created.getResponse().getContentAsString()).read("$.id");

        mvc.perform(get("/api/v1/admin/places").cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].name").value("관리자 등록 장소"));
        mvc.perform(get("/api/v1/admin/places/{id}", placeId).cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.description").value("검토 전 초안"))
                .andExpect(jsonPath("$.activities").isEmpty()).andExpect(jsonPath("$.sources").isEmpty());
        mvc.perform(get("/api/v1/places").param("query", "관리자 등록 장소"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        mvc.perform(get("/api/v1/places/{id}", placeId)).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("운영자는 새 장소 초안에 종목과 실내외 구분, 시즌을 함께 저장할 수 있다")
    void adminCreatesDraftWithActivities() throws Exception {
        var region = regions.save(Region.builder().name("종목 등록 지역").build());
        var type = activityType("스키");
        var admin = login("admin@example.com", "12341234");

        var created = mvc.perform(post("/api/v1/admin/places").cookie(admin.cookies())
                        .header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"regionId":%d,"name":"종목 등록 장소","address":"테스트 주소",
                                 "latitude":37.5,"longitude":127.1,
                                 "activities":[{"activityTypeId":%d,"environmentType":"OUTDOOR","seasons":["WINTER"]}]}
                                """.formatted(region.getId(), type.getId())))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("DRAFT")).andReturn();
        Number placeId = JsonPath.parse(created.getResponse().getContentAsString()).read("$.id");

        entityManager.flush();
        entityManager.clear();
        mvc.perform(get("/api/v1/admin/places/{id}", placeId).cookie(admin.cookies()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activities[0].activityTypeId").value(type.getId()))
                .andExpect(jsonPath("$.activities[0].environmentType").value("OUTDOOR"))
                .andExpect(jsonPath("$.activities[0].seasons").value(contains("WINTER")));
    }

    @Test
    @DisplayName("등록 요청의 종목이 존재하지 않으면 새 장소도 저장하지 않는다")
    void rollsBackDraftCreationWhenActivityTypeDoesNotExist() throws Exception {
        var region = regions.save(Region.builder().name("등록 실패 테스트 지역").build());
        var admin = login("admin@example.com", "12341234");
        TestTransaction.flagForCommit();
        TestTransaction.end();

        try {
            mvc.perform(post("/api/v1/admin/places").cookie(admin.cookies())
                            .header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"regionId":%d,"name":"등록 실패 장소","address":"테스트 주소",
                                     "latitude":37.5,"longitude":127.1,
                                     "activities":[{"activityTypeId":%d,"seasons":[]}]}
                                    """.formatted(region.getId(), Long.MAX_VALUE)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("PLACE_INVALID_ACTIVITY_TYPE"));
            mvc.perform(get("/api/v1/admin/places").cookie(admin.cookies())
                            .param("query", "등록 실패 장소").param("page", "0"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        } finally {
            jdbc.update("delete from place where region_id = ?", region.getId());
            jdbc.update("delete from region where region_id = ?", region.getId());
        }
    }

    @Test
    @DisplayName("운영자는 검수 전 장소를 ID 내림차순으로 조회하고 페이지를 이동할 수 있다")
    void adminPagesAndFiltersDraftPlaces() throws Exception {
        var region = regions.save(Region.builder().name("목록 테스트 지역").build());
        var first = places.save(Place.builder().region(region).name("목록 첫 장소").build());
        var second = places.save(Place.builder().region(region).name("목록 둘째 장소").nameAlias("Review_2").build());
        places.save(Place.builder().region(region).name("목록 공개 장소").nameAlias("Review_3")
                .publishStatus(PlacePublishStatus.PUBLISHED).build());
        places.save(Place.builder().region(region).name("목록 숨김 장소")
                .publishStatus(PlacePublishStatus.HIDDEN).build());
        var admin = login("admin@example.com", "12341234");

        mvc.perform(get("/api/v1/admin/places").param("status", "DRAFT").cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(20)).andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].id").value(second.getId()))
                .andExpect(jsonPath("$.items[0].status").value("DRAFT"))
                .andExpect(jsonPath("$.items[0].regionName").value("목록 테스트 지역"));
        mvc.perform(get("/api/v1/admin/places").param("status", "DRAFT").param("page", "1").param("size", "1")
                        .cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.page").value(1))
                .andExpect(jsonPath("$.size").value(1)).andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].id").value(first.getId()));
        mvc.perform(get("/api/v1/admin/places").param("query", " review_ ").param("status", "DRAFT")
                        .cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].id").value(second.getId()));
        mvc.perform(get("/api/v1/admin/places").param("query", "Review_3").cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].status").value("PUBLISHED"));
        mvc.perform(get("/api/v1/admin/places").param("query", "review%").cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0))
                .andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get("/api/v1/admin/places").param("size", "51").cookie(admin.cookies()))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("운영자는 검수 전 장소의 기본 정보와 종목, 확인 여부가 다른 출처를 조회할 수 있다")
    void adminReadsDraftPlaceDetails() throws Exception {
        var region = regions.save(Region.builder().name("상세 테스트 지역").build());
        var place = places.save(Place.builder().region(region).name("수집된 검수 전 장소").nameAlias("수집 별칭")
                .address("수집 주소").introduce("수집 소개").latitude(new BigDecimal("37.5"))
                .longitude(new BigDecimal("127.1")).homepage("https://example.com").build());
        var other = places.save(Place.builder().region(region).name("다른 장소").build());
        var category = ActivityCategory.builder().name("수집 종목 분류").build();
        entityManager.persist(category);
        var type = ActivityType.builder().category(category).name("스키").build();
        entityManager.persist(type);
        var activity = PlaceActivity.builder().place(place).activityType(type).environmentType("OUTDOOR").build();
        entityManager.persist(activity);
        entityManager.persist(PlaceActivitySeason.builder().placeActivity(activity).season("WINTER").build());
        entityManager.persist(PlaceActivity.builder().place(other).activityType(type).build());
        sourceFor(place);
        sources.saveAndFlush(SourceRecord.builder().place(place).type("TOUR_API")
                .url("https://example.com/tour-api").build());
        sourceFor(other);
        entityManager.clear();
        var admin = login("admin@example.com", "12341234");

        mvc.perform(get("/api/v1/admin/places/{id}", place.getId()).cookie(admin.cookies()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(place.getId()))
                .andExpect(jsonPath("$.name").value("수집된 검수 전 장소"))
                .andExpect(jsonPath("$.nameAlias").value("수집 별칭"))
                .andExpect(jsonPath("$.address").value("수집 주소"))
                .andExpect(jsonPath("$.description").value("수집 소개"))
                .andExpect(jsonPath("$.latitude").value(37.5))
                .andExpect(jsonPath("$.longitude").value(127.1))
                .andExpect(jsonPath("$.homepage").value("https://example.com"))
                .andExpect(jsonPath("$.regionId").value(region.getId()))
                .andExpect(jsonPath("$.regionName").value("상세 테스트 지역"))
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.activities.length()").value(1))
                .andExpect(jsonPath("$.activities[0].activityTypeName").value("스키"))
                .andExpect(jsonPath("$.activities[0].seasons[0]").value("WINTER"))
                .andExpect(jsonPath("$.sources.length()").value(2))
                .andExpect(jsonPath("$.sources[0].url").value("https://example.com/place"))
                .andExpect(jsonPath("$.sources[0].verifiedAt").value("2026-11-21T00:00:00"))
                .andExpect(jsonPath("$.sources[1].url").value("https://example.com/tour-api"))
                .andExpect(jsonPath("$.sources[1].type").value("TOUR_API"))
                .andExpect(jsonPath("$.sources[1].verifiedAt").doesNotExist());
        mvc.perform(get("/api/v1/admin/places/{id}", Long.MAX_VALUE).cookie(admin.cookies()))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("운영자 수정 선택 목록에는 하위 지역과 세부 종목의 이름이 포함된다")
    void adminReadsPlaceEditOptions() throws Exception {
        var parent = regions.save(Region.builder().name("강원").build());
        var district = regions.save(Region.builder().parent(parent).name("평창").build());
        var type = activityType("스키");
        var admin = login("admin@example.com", "12341234");

        mvc.perform(get("/api/v1/admin/places/edit-options").cookie(admin.cookies()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.regions[?(@.id == %d)].name".formatted(district.getId())).value(contains("평창")))
                .andExpect(jsonPath("$.regions[?(@.id == %d)].parentName".formatted(district.getId())).value(contains("강원")))
                .andExpect(jsonPath("$.activities[?(@.id == %d)].name".formatted(type.getId())).value(contains("스키")))
                .andExpect(jsonPath("$.activities[?(@.id == %d)].categoryName".formatted(type.getId())).value(contains("스키 분류")));
    }

    @Test
    @DisplayName("운영자는 공개 조건을 충족한 장소를 공개하고 숨겼다가 다시 공개할 수 있다")
    void adminChangesPlaceVisibility() throws Exception {
        var region = regions.save(Region.builder().name("공개 전환 테스트 지역").build());
        var name = "공개 전환 테스트 장소";
        var place = places.save(Place.builder().region(region).name(name).build());
        var publicPath = "/api/v1/places/" + place.getId();
        var admin = login("admin@example.com", "12341234");

        mvc.perform(placeVisibilityRequest(place.getId(), PlacePublishStatus.PUBLISHED, admin)).andExpect(status().isBadRequest());
        mvc.perform(get(publicPath)).andExpect(status().isNotFound());
        sourceFor(place);
        var category = ActivityCategory.builder().name("스키").build();
        entityManager.persist(category);
        var type = ActivityType.builder().category(category).name("스키").build();
        entityManager.persist(type);
        entityManager.persist(new PlaceActivity(place, type, "OUTDOOR"));
        mvc.perform(placeVisibilityRequest(place.getId(), PlacePublishStatus.PUBLISHED, admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PUBLISHED"));
        mvc.perform(get(publicPath)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/places").param("query", name))
                .andExpect(jsonPath("$.items[0].id").value(place.getId()));

        mvc.perform(placeVisibilityRequest(place.getId(), PlacePublishStatus.HIDDEN, admin)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("HIDDEN"));
        mvc.perform(get(publicPath)).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/places").param("query", name))
                .andExpect(jsonPath("$.totalElements").value(0));

        mvc.perform(placeVisibilityRequest(place.getId(), PlacePublishStatus.PUBLISHED, admin)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PUBLISHED"));
        entityManager.flush();
        entityManager.clear();
        mvc.perform(get(publicPath)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/places").param("query", name))
                .andExpect(jsonPath("$.items[0].id").value(place.getId()));
    }

    private MockHttpServletRequestBuilder placeVisibilityRequest(long placeId, PlacePublishStatus status, AuthTestClient admin) {
        return patch("/api/v1/admin/places/{id}/visibility", placeId).cookie(admin.cookies())
                .header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"" + status.name() + "\"}");
    }

    @Test
    @DisplayName("비로그인 사용자의 운영자 조회와 일반 회원의 운영자 조회·등록·공개 상태 변경을 거절한다")
    void memberCannotUseAdminPlaces() throws Exception {
        var place = publishedPlace("운영자 조회 권한 테스트 장소");
        var guest = mvc.perform(get("/api/v1/admin/dashboard"));
        guest.andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/admin/places").param("status", "DRAFT")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/admin/places/{id}", place.getId())).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/admin/places/edit-options")).andExpect(status().isUnauthorized());
        AuthTestClient.create(mvc).signup("place-user@example.com", "password123", "회원");
        var member = login("place-user@example.com", "password123");
        mvc.perform(placeVisibilityRequest(place.getId(), PlacePublishStatus.HIDDEN, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/dashboard").cookie(member.cookies()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/places").param("status", "DRAFT").cookie(member.cookies()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/places/{id}", place.getId()).cookie(member.cookies()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/places/edit-options").cookie(member.cookies()))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/places").cookie(member.cookies())
                        .header(member.header(), member.token()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"regionId":1,"name":"허용 안 됨","address":"주소",
                                 "latitude":37.5,"longitude":127.1}
                                """))
                .andExpect(status().isForbidden());
        mvc.perform(updatePlaceRequest(place.getId(), member, """
                {"activities":[]}
                """)).andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("운영자는 초안의 기본 정보와 종목·출처를 저장하고 공개 상태 변경 없이 다시 조회한다")
    void adminUpdatesDraftDetails() throws Exception {
        var region = regions.save(Region.builder().name("수정 전 지역").build());
        var nextRegion = regions.save(Region.builder().name("수정 후 지역").build());
        var place = places.save(Place.builder().region(region).name("수정 전 장소").build());
        var type = activityType("스키");
        var nextType = activityType("클라이밍");
        var activity = new PlaceActivity(place, type, "OUTDOOR");
        entityManager.persist(activity);
        entityManager.persist(new PlaceActivitySeason(activity, "WINTER"));
        var removed = new PlaceActivity(place, activityType("카약"), "OUTDOOR");
        entityManager.persist(removed);
        entityManager.persist(new PlaceActivitySeason(removed, "SUMMER"));
        var original = sources.save(SourceRecord.builder().place(place)
                .type("TOUR_API").url("https://example.com/import").build());
        var admin = login("admin@example.com", "12341234");

        mvc.perform(updatePlaceRequest(place.getId(), admin, """
                {"basicInfo":{"regionId":%d,"name":"수정 후 장소","nameAlias":"수정 별칭",
                   "address":"수정 주소","description":"수정 소개","latitude":37.51,"longitude":127.21,
                   "homepage":"https://example.com/home"},
                 "activities":[{"activityTypeId":%d,"environmentType":"MIXED","seasons":["SPRING"]},
                               {"activityTypeId":%d,"environmentType":"INDOOR","seasons":[]}],
                 "source":{"url":"https://example.com/evidence","verifiedFields":["address","activities"],
                           "verifiedOn":"2020-01-02"}}
                """.formatted(nextRegion.getId(), type.getId(), nextType.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.sources[0].verifiedAt").value("2020-01-02T00:00:00"));
        entityManager.flush();
        entityManager.clear();

        mvc.perform(get("/api/v1/admin/places/{id}", place.getId()).cookie(admin.cookies()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("수정 후 장소"))
                .andExpect(jsonPath("$.nameAlias").value("수정 별칭"))
                .andExpect(jsonPath("$.regionId").value(nextRegion.getId()))
                .andExpect(jsonPath("$.address").value("수정 주소"))
                .andExpect(jsonPath("$.description").value("수정 소개"))
                .andExpect(jsonPath("$.latitude").value(37.51))
                .andExpect(jsonPath("$.longitude").value(127.21))
                .andExpect(jsonPath("$.homepage").value("https://example.com/home"))
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.activities.length()").value(2))
                .andExpect(jsonPath("$.activities[0].placeActivityId").value(activity.getId()))
                .andExpect(jsonPath("$.activities[0].environmentType").value("MIXED"))
                .andExpect(jsonPath("$.activities[0].seasons[0]").value("SPRING"))
                .andExpect(jsonPath("$.activities[1].activityTypeId").value(nextType.getId()))
                .andExpect(jsonPath("$.sources.length()").value(2))
                .andExpect(jsonPath("$.sources[0].verifiedFields").value("activities,address"))
                .andExpect(jsonPath("$.sources[1].sourceRecordId").value(original.getId()))
                .andExpect(jsonPath("$.sources[1].verifiedAt").doesNotExist());
        assertThat(jdbc.queryForObject("""
                select s.verifier_id = u.user_id
                from source_record s join `user` u on u.email = 'admin@example.com'
                where s.place_id = ? and s.url = 'https://example.com/evidence'
                """, Boolean.class, place.getId())).isTrue();
        mvc.perform(get("/api/v1/places").param("query", "수정 후 장소"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        mvc.perform(get("/api/v1/places/{id}", place.getId())).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("출처만 저장해도 장소 정보와 종목이 유지되고 같은 확인 기록의 재시도는 중복 저장하지 않는다")
    void keepsOmittedSectionsAndReusesVerificationSource() throws Exception {
        var region = regions.save(Region.builder().name("출처 테스트 지역").build());
        var place = places.save(Place.builder().region(region).name("기존 장소명").build());
        var type = activityType("스키");
        entityManager.persist(new PlaceActivity(place, type, null));
        var admin = login("admin@example.com", "12341234");
        var body = """
                {"source":{"url":"https://example.com/Address","verifiedFields":["address"],"verifiedOn":"%s"}}
                """;

        mvc.perform(updatePlaceRequest(place.getId(), admin, body.formatted("2020-01-02")))
                .andExpect(status().isOk());
        mvc.perform(updatePlaceRequest(place.getId(), admin, body.formatted("2020-01-02")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sources.length()").value(1));
        mvc.perform(updatePlaceRequest(place.getId(), admin, body.formatted("2020-02-02")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sources.length()").value(2))
                .andExpect(jsonPath("$.name").value("기존 장소명"))
                .andExpect(jsonPath("$.activities[0].activityTypeId").value(type.getId()));
        mvc.perform(updatePlaceRequest(place.getId(), admin, """
                {"activities":[]}
                """)).andExpect(status().isOk())
                .andExpect(jsonPath("$.activities").isEmpty())
                .andExpect(jsonPath("$.sources.length()").value(2));
    }

    @Test
    @DisplayName("운영자는 초안 검수 출처의 값을 정정하고 삭제할 수 있으며 공지와 수집 출처는 보호한다")
    void managesOnlyUnlinkedDraftVerificationSources() throws Exception {
        var region = regions.save(Region.builder().name("출처 정정 지역").build());
        var place = places.save(Place.builder().region(region).name("출처 정정 장소").build());
        var other = places.save(Place.builder().region(region).name("다른 장소").build());
        var published = places.save(Place.builder().region(region).name("공개 장소")
                .publishStatus(PlacePublishStatus.PUBLISHED).build());
        var editable = sourceFor(place);
        var linked = sourceFor(place);
        var imported = sources.saveAndFlush(SourceRecord.builder().place(place).type("TOUR_API")
                .url("https://example.com/imported").build());
        var publishedSource = sourceFor(published);
        saveNotice(place, linked, "참조 중인 공지", PlacePublishStatus.DRAFT);
        var admin = login("admin@example.com", "12341234");
        var path = "/api/v1/admin/places/{placeId}/sources/{sourceId}";
        var corrected = """
                {"url":"https://example.com/corrected","verifiedFields":["homepage"],"verifiedOn":"2026-11-25"}
                """;

        mvc.perform(patch(path, place.getId(), editable.getId()).cookie(admin.cookies())
                        .header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON).content(corrected))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sources[0].sourceRecordId").value(editable.getId()))
                .andExpect(jsonPath("$.sources[0].url").value("https://example.com/corrected"))
                .andExpect(jsonPath("$.sources[0].verifiedFields").value("homepage"))
                .andExpect(jsonPath("$.sources[0].verifiedAt").value("2026-11-25T00:00:00"))
                .andExpect(jsonPath("$.sources[0].management").value("EDITABLE"))
                .andExpect(jsonPath("$.sources[1].management").value("NOTICE_LINKED"))
                .andExpect(jsonPath("$.sources[2].management").value("NOT_PLACE_VERIFICATION"));
        mvc.perform(patch(path, place.getId(), linked.getId()).cookie(admin.cookies())
                        .header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON).content(corrected))
                .andExpect(status().isConflict());
        for (var protectedSource : List.of(linked, imported)) {
            mvc.perform(delete(path, place.getId(), protectedSource.getId()).cookie(admin.cookies())
                            .header(admin.header(), admin.token()))
                    .andExpect(status().isConflict());
        }
        mvc.perform(delete(path, other.getId(), editable.getId()).cookie(admin.cookies())
                        .header(admin.header(), admin.token()))
                .andExpect(status().isNotFound());
        mvc.perform(delete(path, published.getId(), publishedSource.getId()).cookie(admin.cookies())
                        .header(admin.header(), admin.token()))
                .andExpect(status().isConflict());
        mvc.perform(delete(path, place.getId(), editable.getId()).cookie(admin.cookies())
                        .header(admin.header(), admin.token()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sources.length()").value(2));
        entityManager.flush();
        entityManager.clear();
        assertThat(sources.findById(editable.getId())).isEmpty();
        assertThat(sources.findById(linked.getId())).isPresent();
        assertThat(sources.findById(imported.getId())).isPresent();
    }

    @Test
    @DisplayName("초안 수정은 초안 이외의 상태와 잘못된 좌표, 중복 종목·시즌, 불완전한 출처를 거절한다")
    void rejectsNonDraftPlacesAndInvalidUpdates() throws Exception {
        var region = regions.save(Region.builder().name("검증 테스트 지역").build());
        var draft = places.save(Place.builder().region(region).name("검증 초안").build());
        var publicPlace = places.save(Place.builder().region(region).publishStatus(PlacePublishStatus.PUBLISHED).build());
        var hiddenPlace = places.save(Place.builder().region(region).publishStatus(PlacePublishStatus.HIDDEN).build());
        var type = activityType("서핑");
        var admin = login("admin@example.com", "12341234");

        for (var place : List.of(publicPlace, hiddenPlace)) {
            mvc.perform(updatePlaceRequest(place.getId(), admin, """
                    {"activities":[]}
                    """)).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PLACE_NOT_DRAFT"));
        }
        mvc.perform(updatePlaceRequest(Long.MAX_VALUE, admin, """
                {"activities":[]}
                """)).andExpect(status().isNotFound());
        for (var invalid : List.of(
                "{}",
                """
                {"basicInfo":{"regionId":%d,"latitude":91}}
                """.formatted(region.getId()),
                """
                {"activities":[{"activityTypeId":%d,"seasons":[]},{"activityTypeId":%d,"seasons":[]}]}
                """.formatted(type.getId(), type.getId()),
                """
                {"activities":[{"activityTypeId":%d,"seasons":["SUMMER","SUMMER"]}]}
                """.formatted(type.getId()),
                """
                {"source":{"url":"https://example.com","verifiedFields":["address"]}}
                """,
                """
                {"source":{"url":"ftp://example.com","verifiedFields":["address"],"verifiedOn":"2020-01-02"}}
                """,
                """
                {"source":{"url":"https://example.com","verifiedFields":["notice"],"verifiedOn":"2020-01-02"}}
                """)) {
            mvc.perform(updatePlaceRequest(draft.getId(), admin, invalid)).andExpect(status().isBadRequest());
        }
    }

    @Test
    @DisplayName("수정 요청에 없는 종목 ID가 포함되면 기본 정보와 출처도 저장하지 않는다")
    void rollsBackDraftUpdateWhenActivityTypeDoesNotExist() throws Exception {
        var region = regions.save(Region.builder().name("저장 실패 테스트 지역").build());
        var place = places.save(Place.builder().region(region).name("기존 장소").build());
        var admin = login("admin@example.com", "12341234");
        TestTransaction.flagForCommit();
        TestTransaction.end();

        try {
            mvc.perform(updatePlaceRequest(place.getId(), admin, """
                    {"basicInfo":{"regionId":%d,"name":"실패한 변경"},
                     "activities":[{"activityTypeId":%d,"seasons":[]}],
                     "source":{"url":"https://example.com","verifiedFields":["name"],"verifiedOn":"2020-01-02"}}
                    """.formatted(region.getId(), Long.MAX_VALUE)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("PLACE_INVALID_ACTIVITY_TYPE"));
            mvc.perform(get("/api/v1/admin/places/{id}", place.getId()).cookie(admin.cookies()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("기존 장소"))
                    .andExpect(jsonPath("$.activities").isEmpty()).andExpect(jsonPath("$.sources").isEmpty());
        } finally {
            jdbc.update("delete from place where place_id = ?", place.getId());
            jdbc.update("delete from region where region_id = ?", region.getId());
        }
    }

    @Test
    @DisplayName("운영자는 공지 초안에 새 출처를 기록하고 수정한 내용을 장소별 목록에서 확인한다")
    void adminCreatesAndUpdatesNoticeDraft() throws Exception {
        var place = publishedPlace("공지 관리 장소");
        var otherPlace = publishedPlace("다른 장소");
        var existingSource = sourceFor(place);
        var admin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId());

        var created = mvc.perform(post(path).cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"휴무 안내","content":"초안 내용","validFrom":"2026-11-23T09:00:00",
                                 "source":{"url":"https://example.com/holiday","verifiedAt":"2026-11-22T00:00:00"}}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.publishStatus").value("DRAFT"))
                .andExpect(jsonPath("$.source.url").value("https://example.com/holiday"))
                .andExpect(jsonPath("$.source.verifiedAt").value("2026-11-22T00:00:00"))
                .andReturn();
        var createdNotice = JsonPath.parse(created.getResponse().getContentAsString());
        Number noticeId = createdNotice.read("$.placeNoticeId");
        Number sourceId = createdNotice.read("$.source.sourceRecordId");

        entityManager.flush();
        entityManager.clear();
        var savedSource = sources.findById(sourceId.longValue()).orElseThrow();
        assertThat(savedSource.getPlace().getId()).isEqualTo(place.getId());
        assertThat(savedSource.getVerifierId()).isNotNull();
        mvc.perform(get("/api/v1/places/{id}", place.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.notices").isEmpty())
                .andExpect(jsonPath("$.sources.length()").value(1))
                .andExpect(jsonPath("$.sources[0].sourceRecordId").value(existingSource.getId().intValue()));

        mvc.perform(patch(path + "/" + noticeId).cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(noticeBody("수정한 휴무 안내", existingSource.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("수정한 휴무 안내"))
                .andExpect(jsonPath("$.publishStatus").value("DRAFT"))
                .andExpect(jsonPath("$.validFrom").doesNotExist())
                .andExpect(jsonPath("$.source.sourceRecordId").value(existingSource.getId().intValue()));
        entityManager.flush();
        entityManager.clear();

        mvc.perform(get(path).cookie(admin.cookies()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(20))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].placeNoticeId").value(noticeId.intValue()))
                .andExpect(jsonPath("$.items[0].title").value("수정한 휴무 안내"))
                .andExpect(jsonPath("$.items[0].source.url").value("https://example.com/place"));
        mvc.perform(get(noticePath(otherPlace.getId())).cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
    }

    @Test
    @DisplayName("운영자는 장소의 공지를 ID 내림차순으로 조회하고 페이지를 이동할 수 있다")
    void adminPaginatesNoticesInDescendingOrder() throws Exception {
        var place = publishedPlace("공지 목록 장소");
        var source = sourceFor(place);
        var first = saveNotice(place, source, "먼저 저장한 공지", PlacePublishStatus.DRAFT);
        var last = saveNotice(place, source, "나중에 저장한 공지", PlacePublishStatus.PUBLISHED);
        var admin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId());

        mvc.perform(get(path).cookie(admin.cookies()).param("size", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].placeNoticeId").value(last.getId().intValue()))
                .andExpect(jsonPath("$.items[0].publishStatus").value("PUBLISHED"))
                .andExpect(jsonPath("$.totalElements").value(2));
        mvc.perform(get(path).cookie(admin.cookies()).param("page", "1").param("size", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].placeNoticeId").value(first.getId().intValue()));
        mvc.perform(get(path).cookie(admin.cookies()).param("size", "51"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("size"));
        mvc.perform(get(noticePath(Long.MAX_VALUE)).cookie(admin.cookies()))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("PLACE_NOT_FOUND"));
    }

    @Test
    @DisplayName("다른 장소의 출처를 등록·수정에 쓸 수 없고 다른 장소의 공지를 수정할 수 없다")
    void rejectsNoticeAndSourceFromOtherPlace() throws Exception {
        var place = publishedPlace("공지 대상 장소");
        var otherPlace = publishedPlace("출처가 속한 장소");
        var source = sourceFor(place);
        var otherSource = sourceFor(otherPlace);
        var draft = saveNotice(place, source, "원래 제목", PlacePublishStatus.DRAFT);
        var admin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId());
        String body = noticeBody("변경할 제목", otherSource.getId());

        mvc.perform(post(path).cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("PLACE_NOTICE_INVALID_SOURCE"));
        mvc.perform(patch(path + "/" + draft.getId()).cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("PLACE_NOTICE_INVALID_SOURCE"));
        mvc.perform(patch(noticePath(otherPlace.getId()) + "/" + draft.getId())
                        .cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("PLACE_NOTICE_NOT_FOUND"));
        mvc.perform(get(path).cookie(admin.cookies()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].title").value("원래 제목"));
    }

    @Test
    @DisplayName("초안 등록은 종료 시각이 시작 시각보다 빠르면 거절한다")
    void rejectsInvalidValidityPeriod() throws Exception {
        var place = publishedPlace("유효기간 검사 장소");
        var source = sourceFor(place);
        var admin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId());

        mvc.perform(post(path).cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"유효기간이 잘못된 공지","content":"본문","sourceRecordId":%d,
                                 "validFrom":"2026-11-24T00:00:00","validUntil":"2026-11-23T00:00:00"}
                                """.formatted(source.getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fieldErrors[0].field").value("validityPeriodValid"));
    }

    @Test
    @DisplayName("초안의 최초 공개에서만 이벤트를 만들고 수정과 숨김·재공개 뒤에도 같은 이벤트를 유지한다")
    void firstPublicationCreatesOneEventAcrossTheNoticeLifecycle() throws Exception {
        var place = publishedPlace("공개 흐름 장소");
        var source = sourceFor(place);
        var draft = saveNotice(place, source, "공개 전 제목", PlacePublishStatus.DRAFT);
        var admin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId()) + "/" + draft.getId();
        assertThat(eventIds(draft.getId())).isEmpty();

        mvc.perform(patch(path).param("publish", "true").cookie(admin.cookies())
                        .header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON)
                        .content(noticeBody("처음 공개한 공지", source.getId())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.publishStatus").value("PUBLISHED"));
        entityManager.flush();
        entityManager.clear();
        var event = jdbc.queryForMap("""
                SELECT place_change_event_id, task_status, processed_at FROM place_change_event WHERE place_notice_id = ?
                """, draft.getId());
        long eventId = ((Number) event.get("place_change_event_id")).longValue();
        assertThat(event).containsEntry("task_status", "PENDING").containsEntry("processed_at", null);
        assertThat(eventEligibleAt(draft.getId())).isEqualTo(PUBLISHED_AT);
        mvc.perform(get("/api/v1/places/{id}", place.getId()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notices[0].title").value("처음 공개한 공지"));

        mvc.perform(patch(path).param("publish", "true").cookie(admin.cookies())
                        .header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON)
                        .content(noticeBody("다시 도착한 공개 요청", source.getId())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("처음 공개한 공지"));
        mvc.perform(patch(path).cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON).content(noticeBody("수정한 공개 공지", source.getId())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("수정한 공개 공지"))
                .andExpect(jsonPath("$.publishStatus").value("PUBLISHED"));
        jdbc.update("UPDATE place_change_event SET task_status = 'COMPLETED', processed_at = ? WHERE place_change_event_id = ?",
                LocalDateTime.of(2026, 11, 23, 12, 0), eventId);

        mvc.perform(visibilityRequest(path, false, admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.publishStatus").value("HIDDEN"));
        mvc.perform(get("/api/v1/places/{id}", place.getId()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notices").isEmpty());
        mvc.perform(visibilityRequest(path, true, admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.publishStatus").value("PUBLISHED"));
        mvc.perform(get("/api/v1/places/{id}", place.getId()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notices[0].title").value("수정한 공개 공지"));
        assertThat(eventIds(draft.getId())).containsExactly(eventId);
        assertThat(eventEligibleAt(draft.getId())).isEqualTo(PUBLISHED_AT);
        assertThat(jdbc.queryForObject("SELECT task_status FROM place_change_event WHERE place_change_event_id = ?",
                String.class, eventId)).isEqualTo("COMPLETED");
    }

    @ParameterizedTest
    @CsvSource({
            "2026-11-24T09:00:00, 2026-11-24T10:00:00.123456",
            "2026-11-24T11:00:00, 2026-11-24T11:00:00"
    })
    @DisplayName("공지 최초 공개 시 유효기간 시작일과 공개 시각 중 늦은 시각을 저장한다")
    void firstPublicationUsesTheLaterEligibleTime(String validFrom, String expectedEligibleAt) throws Exception {
        var place = publishedPlace("알림 기준 시각 검사 장소");
        var source = sourceFor(place);
        var draft = saveNotice(place, source, "저장된 초안", PlacePublishStatus.DRAFT);
        var admin = login("admin@example.com", "12341234");

        mvc.perform(patch(noticePath(place.getId()) + "/" + draft.getId()).param("publish", "true")
                        .cookie(admin.cookies()).header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"공지","content":"본문","sourceRecordId":%d,"validFrom":"%s"}
                                """.formatted(source.getId(), validFrom)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.publishStatus").value("PUBLISHED"));

        assertThat(eventEligibleAt(draft.getId())).isEqualTo(LocalDateTime.parse(expectedEligibleAt));
    }

    @Test
    @DisplayName("공지 공개 요청 두 건이 겹쳐도 둘 다 성공하고 이벤트는 한 건만 남는다")
    void concurrentPublicationKeepsOneEvent() throws Exception {
        var place = publishedPlace("동시 공개 요청 장소");
        var draft = saveNotice(place, sourceFor(place), "동시 공개 공지", PlacePublishStatus.DRAFT);
        var firstAdmin = login("admin@example.com", "12341234");
        var secondAdmin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId()) + "/" + draft.getId();
        TestTransaction.flagForCommit();
        TestTransaction.end();

        runTogether(
                () -> mvc.perform(visibilityRequest(path, true, firstAdmin)).andExpect(status().isOk()).andReturn(),
                () -> mvc.perform(visibilityRequest(path, true, secondAdmin)).andExpect(status().isOk()).andReturn());
        assertThat(eventIds(draft.getId())).hasSize(1);
        assertThat(notices.findById(draft.getId()).orElseThrow().getPublishStatus()).isEqualTo(PlacePublishStatus.PUBLISHED);
    }

    @Test
    @DisplayName("작성 즉시 공개 요청이 겹쳐도 같은 요청 ID라면 공지·출처·이벤트를 한 건씩 저장한다")
    void directPublicationReusesTheNoticeForTheSameRequestId() throws Exception {
        var place = publishedPlace("작성 즉시 공개 장소");
        var firstAdmin = login("admin@example.com", "12341234");
        var secondAdmin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId());
        String requestId = UUID.randomUUID().toString();
        TestTransaction.flagForCommit();
        TestTransaction.end();

        mvc.perform(directPublicationRequest(path, firstAdmin))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("PLACE_NOTICE_PUBLICATION_REQUEST_REQUIRED"));
        var replies = runTogether(
                () -> mvc.perform(directPublicationRequest(path, firstAdmin).param("publicationRequestId", requestId))
                        .andExpect(status().isCreated()).andExpect(jsonPath("$.publishStatus").value("PUBLISHED")).andReturn(),
                () -> mvc.perform(directPublicationRequest(path, secondAdmin).param("publicationRequestId", requestId))
                        .andExpect(status().isCreated()).andExpect(jsonPath("$.publishStatus").value("PUBLISHED")).andReturn());
        long noticeId = noticeId(replies.getFirst());
        assertThat(noticeId(replies.getLast())).isEqualTo(noticeId);
        assertThat(eventIds(noticeId)).hasSize(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM source_record WHERE place_id = ?", Long.class, place.getId()))
                .isEqualTo(1L);
        mvc.perform(get(path).cookie(firstAdmin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1));
        mvc.perform(get("/api/v1/places/{id}", place.getId()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.notices[0].placeNoticeId").value(noticeId))
                .andExpect(jsonPath("$.sources[0].url").value("https://example.com/direct"));
    }

    @Test
    @DisplayName("이벤트를 DB에 저장하지 못하면 공지 수정·공개와 새 출처 저장을 함께 취소한다")
    void failedEventInsertRollsBackNoticeAndSource() throws Exception {
        var place = publishedPlace("공개 취소 검사 장소");
        var draft = saveNotice(place, sourceFor(place), "저장된 초안", PlacePublishStatus.DRAFT);
        jdbc.update("INSERT INTO place_change_event (place_notice_id) VALUES (?)", draft.getId());
        var admin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId()) + "/" + draft.getId();
        TestTransaction.flagForCommit();
        TestTransaction.end();

        mvc.perform(patch(path).param("publish", "true").cookie(admin.cookies())
                        .header(admin.header(), admin.token()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"공개 실패 후 저장되면 안 되는 제목","content":"본문",
                                 "source":{"url":"https://example.com/rollback","verifiedAt":"2026-11-22T00:00:00"}}
                                """))
                .andExpect(status().isInternalServerError());
        var saved = notices.findById(draft.getId()).orElseThrow();
        assertThat(saved.getTitle()).isEqualTo("저장된 초안");
        assertThat(saved.getPublishStatus()).isEqualTo(PlacePublishStatus.DRAFT);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM source_record WHERE place_id = ?", Long.class, place.getId()))
                .isEqualTo(1L);
        assertThat(eventIds(draft.getId())).hasSize(1);
        assertThat(eventEligibleAt(draft.getId())).isNull();
    }

    @Test
    @DisplayName("확인일이 없는 출처의 초안 공개와 초안 숨김 요청을 거절한다")
    void rejectsInvalidVisibilityChanges() throws Exception {
        var place = publishedPlace("미확인 출처 검사 장소");
        var source = sources.saveAndFlush(SourceRecord.builder().place(place).url("https://example.com/unverified").build());
        var draft = saveNotice(place, source, "미확인 공지", PlacePublishStatus.DRAFT);
        var admin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId()) + "/" + draft.getId();
        mvc.perform(visibilityRequest(path, true, admin)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("PLACE_NOTICE_UNVERIFIED_SOURCE"));
        mvc.perform(visibilityRequest(path, false, admin)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PLACE_NOTICE_DRAFT_CANNOT_BE_HIDDEN"));
        assertThat(eventIds(draft.getId())).isEmpty();
    }

    @Test
    @DisplayName("초안 등록에는 기존 출처나 새 HTTP 출처 중 하나가 필요하다")
    void requiresExactlyOneValidSource() throws Exception {
        var place = publishedPlace("출처 입력 검사 장소");
        var source = sourceFor(place);
        var admin = login("admin@example.com", "12341234");
        String path = noticePath(place.getId());

        mvc.perform(post(path).cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"title":"출처 없는 공지","content":"본문"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("sourceSelectionValid"));
        mvc.perform(post(path).cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"title":"출처 중복 공지","content":"본문","sourceRecordId":%d,
                                 "source":{"url":"https://example.com/notice","verifiedAt":"2026-11-22T00:00:00"}}
                                """.formatted(source.getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("sourceSelectionValid"));
        mvc.perform(post(path).cookie(admin.cookies()).header(admin.header(), admin.token())
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"title":"잘못된 출처 공지","content":"본문",
                                 "source":{"url":"file:///notice","verifiedAt":"2026-11-22T00:00:00"}}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors[0].field").value("source.url"));
    }

    @Test
    @DisplayName("일반 회원은 운영자 공지 목록 조회, 초안 등록과 수정을 할 수 없다")
    void memberCannotManageNotices() throws Exception {
        var place = publishedPlace("권한 검사 장소");
        var source = sourceFor(place);
        var draft = saveNotice(place, source, "운영자 공지", PlacePublishStatus.DRAFT);
        String path = noticePath(place.getId());
        String body = noticeBody("권한 없는 수정", source.getId());
        AuthTestClient.create(mvc).signup("notice-user@example.com", "password123", "공지 회원");
        var member = login("notice-user@example.com", "password123");

        mvc.perform(get(path)).andExpect(status().isUnauthorized());
        mvc.perform(get(path).cookie(member.cookies())).andExpect(status().isForbidden());
        mvc.perform(post(path).cookie(member.cookies()).header(member.header(), member.token())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        mvc.perform(patch(path + "/" + draft.getId()).cookie(member.cookies()).header(member.header(), member.token())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        mvc.perform(visibilityRequest(path + "/" + draft.getId(), true, member)).andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("회원은 공개 장소에 오류를 제보하고 자신의 접수 목록과 상세만 조회할 수 있다")
    void memberSubmitsAndReadsOnlyOwnPlaceReports() throws Exception {
        var place = publishedPlace("제보 대상 장소");
        var draft = places.saveAndFlush(Place.builder().region(place.getRegion()).name("미공개 장소").build());
        var reporter = signupAndLoginForPlaceReport("reporter@example.com");
        var other = signupAndLoginForPlaceReport("other-reporter@example.com");
        String path = "/api/v1/places/" + place.getId() + "/reports";
        String mine = "/api/v1/members/me/place-reports";

        var guest = AuthTestClient.create(mvc);
        mvc.perform(placeReportRequest(path, guest, "주소 오류")).andExpect(status().isUnauthorized());
        mvc.perform(get(mine)).andExpect(status().isUnauthorized());
        mvc.perform(placeReportRequest(path, reporter, " ")).andExpect(status().isBadRequest());
        mvc.perform(placeReportRequest("/api/v1/places/" + draft.getId() + "/reports", reporter, "주소 오류"))
                .andExpect(status().isNotFound());

        var created = mvc.perform(placeReportRequest(path, reporter, "  주소 오류  "))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.reason").value("주소 오류")).andReturn();
        Number reportId = JsonPath.read(created.getResponse().getContentAsString(), "$.id");
        entityManager.flush();
        entityManager.clear();

        mvc.perform(get(mine).cookie(reporter.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].id").value(reportId));
        mvc.perform(get(mine + "/{id}", reportId).cookie(reporter.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.placeId").value(place.getId()))
                .andExpect(jsonPath("$.status").value("PENDING"));
        mvc.perform(get(mine).cookie(other.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(mine + "/{id}", reportId).cookie(other.cookies())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/places/{id}", place.getId()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("제보 대상 장소"));
    }

    @Test
    @DisplayName("운영자는 제보를 반영하거나 반려하고 회원은 처리 결과와 사유를 확인한다")
    void adminResolvesPlaceReports() throws Exception {
        long existingPendingReports = jdbc.queryForObject(
                "SELECT COUNT(*) FROM correction_request WHERE process_status='PENDING'", Long.class);
        var place = publishedPlace("변경 전 장소");
        var user = signupAndLoginForPlaceReport("resolution-reporter@example.com");
        var admin = login("admin@example.com", "12341234");
        var path = "/api/v1/admin/place-reports";
        var mine = "/api/v1/members/me/place-reports";
        var submissionPath = "/api/v1/places/" + place.getId() + "/reports";
        Number first = JsonPath.read(mvc.perform(placeReportRequest(submissionPath, user, "장소명 오류"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        Number second = JsonPath.read(mvc.perform(placeReportRequest(submissionPath, user, "주소 오류"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        String approve = """
                {"result":"APPROVED","reason":"공식 안내 확인","changes":{"name":"수정한 장소"}}
                """;
        String reject = """
                {"result":"REJECTED","reason":"현재 주소가 맞습니다"}
                """;

        mvc.perform(get(path).cookie(user.cookies())).andExpect(status().isForbidden());
        mvc.perform(get(path + "/" + first).cookie(user.cookies())).andExpect(status().isForbidden());
        mvc.perform(resolvePlaceReport(first, user, approve)).andExpect(status().isForbidden());
        mvc.perform(get(path).cookie(admin.cookies()).param("status", "PENDING"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(existingPendingReports + 2));
        mvc.perform(get(path + "/" + first).cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.report.reason").value("장소명 오류"));
        mvc.perform(resolvePlaceReport(first, admin, """
                {"result":"APPROVED","reason":"확인","changes":{"name":" "}}
                """)).andExpect(status().isBadRequest());
        mvc.perform(resolvePlaceReport(first, admin, approve))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));
        mvc.perform(resolvePlaceReport(first, admin, reject)).andExpect(status().isConflict());
        mvc.perform(resolvePlaceReport(second, admin, reject))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REJECTED"));

        entityManager.flush();
        entityManager.clear();
        mvc.perform(get(path).cookie(admin.cookies()).param("status", "PENDING"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(existingPendingReports));
        mvc.perform(get(path + "/" + first).cookie(admin.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.processorId").isNumber());
        mvc.perform(get(mine + "/" + first).cookie(user.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.resolutionReason").value("공식 안내 확인"));
        mvc.perform(get(mine + "/" + second).cookie(user.cookies()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REJECTED"))
                .andExpect(jsonPath("$.resolutionReason").value("현재 주소가 맞습니다"));
        mvc.perform(get("/api/v1/places/{id}", place.getId()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("수정한 장소"));
    }

    @Test
    @DisplayName("장소 변경 저장이 실패하면 제보의 처리 상태와 사유를 함께 되돌린다")
    void placeReportResolutionRollsBackWhenPlaceWriteFails() throws Exception {
        var place = publishedPlace("반영 실패 검증 장소");
        var user = signupAndLoginForPlaceReport("rollback-reporter@example.com");
        var admin = login("admin@example.com", "12341234");
        var request = placeReportRequest("/api/v1/places/" + place.getId() + "/reports", user, "장소명 오류");
        Number reportId = JsonPath.read(mvc.perform(request).andExpect(status().isCreated()).andReturn()
                .getResponse().getContentAsString(), "$.id");
        TestTransaction.flagForCommit();
        TestTransaction.end();

        try {
            jdbc.execute("""
                    ALTER TABLE place ADD CONSTRAINT ck_test_place_report_rollback
                    CHECK (name <> '강제로 저장 실패')
                    """);
            mvc.perform(resolvePlaceReport(reportId, admin, """
                    {"result":"APPROVED","reason":"수정 시도","changes":{"name":"강제로 저장 실패"}}
                    """)).andExpect(status().isInternalServerError());
            mvc.perform(get("/api/v1/members/me/place-reports/{id}", reportId).cookie(user.cookies()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING"))
                    .andExpect(jsonPath("$.resolutionReason").isEmpty());
            mvc.perform(get("/api/v1/places/{id}", place.getId()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("반영 실패 검증 장소"));
        } finally {
            jdbc.execute("ALTER TABLE place DROP CHECK ck_test_place_report_rollback");
            jdbc.update("DELETE FROM place_activity WHERE place_id = ?", place.getId());
            jdbc.update("DELETE FROM place WHERE place_id = ?", place.getId());
            jdbc.update("DELETE FROM region WHERE region_id = ?", place.getRegion().getId());
            jdbc.update("DELETE FROM refresh_token WHERE user_id = (SELECT user_id FROM `user` WHERE email = ?)",
                    "rollback-reporter@example.com");
            jdbc.update("DELETE FROM `user` WHERE email = ?", "rollback-reporter@example.com");
        }
    }

    private MockHttpServletRequestBuilder resolvePlaceReport(Number id, AuthTestClient login, String body) {
        return patch("/api/v1/admin/place-reports/{id}/resolution", id).cookie(login.cookies())
                .header(login.header(), login.token()).contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private AuthTestClient signupAndLoginForPlaceReport(String email) throws Exception {
        AuthTestClient.create(mvc).signup(email, "password123", "제보 회원");
        return login(email, "password123");
    }

    private MockHttpServletRequestBuilder placeReportRequest(String path, AuthTestClient login, String reason) {
        return post(path).cookie(login.cookies()).header(login.header(), login.token())
                .contentType(MediaType.APPLICATION_JSON).content("""
                        {"reason":"%s"}
                        """.formatted(reason));
    }

    private ActivityType activityType(String name) {
        var category = ActivityCategory.builder().name(name + " 분류").build();
        entityManager.persist(category);
        var type = ActivityType.builder().category(category).name(name).build();
        entityManager.persist(type);
        return type;
    }

    private MockHttpServletRequestBuilder updatePlaceRequest(long placeId, AuthTestClient login, String body) {
        return patch("/api/v1/admin/places/{id}/draft", placeId).cookie(login.cookies())
                .header(login.header(), login.token()).contentType(MediaType.APPLICATION_JSON).content(body);
    }


    @Test
    @DisplayName("운영자 역할이 변경되면 기존 인증 쿠키로 운영 데이터를 조회할 수 없다")
    void currentRoleIsCheckedDespiteExistingToken() throws Exception {
        var admin = login("admin@example.com", "12341234");
        jdbc.update("UPDATE `user` SET role = 'USER' WHERE email = ?", "admin@example.com");
        entityManager.clear();

        mvc.perform(get("/api/v1/admin/dashboard").cookie(admin.cookies()))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/admin/places").cookie(admin.cookies()))
                .andExpect(status().isForbidden());
    }

    private MockHttpServletRequestBuilder visibilityRequest(String noticePath, boolean visible, AuthTestClient login) {
        return patch(noticePath + "/visibility").cookie(login.cookies()).header(login.header(), login.token())
                .contentType(MediaType.APPLICATION_JSON).content("{\"visible\":" + visible + "}");
    }

    private MockHttpServletRequestBuilder directPublicationRequest(String path, AuthTestClient login) {
        return post(path).param("publish", "true").cookie(login.cookies()).header(login.header(), login.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"title":"즉시 공개 공지","content":"본문",
                         "source":{"url":"https://example.com/direct","verifiedAt":"2026-11-22T00:00:00"}}
                        """);
    }

    private long noticeId(MvcResult response) throws Exception {
        Number id = JsonPath.read(response.getResponse().getContentAsString(), "$.placeNoticeId");
        return id.longValue();
    }

    private <T> List<T> runTogether(Callable<T> firstRequest, Callable<T> secondRequest) throws Exception {
        var start = new CyclicBarrier(2);
        try (var requests = Executors.newFixedThreadPool(2)) {
            var first = requests.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return firstRequest.call();
            });
            var second = requests.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return secondRequest.call();
            });
            return List.of(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS));
        }
    }

    private List<Long> eventIds(long noticeId) {
        return jdbc.queryForList("SELECT place_change_event_id FROM place_change_event WHERE place_notice_id = ?", Long.class, noticeId);
    }

    private LocalDateTime eventEligibleAt(long noticeId) {
        return jdbc.queryForObject("SELECT eligible_at FROM place_change_event WHERE place_notice_id = ?", LocalDateTime.class, noticeId);
    }

    private Place publishedPlace(String name) {
        var region = regions.save(Region.builder().name("공지 테스트 지역").build());
        var place = places.saveAndFlush(Place.builder().region(region).name(name)
                .publishStatus(PlacePublishStatus.PUBLISHED).build());
        var category = ActivityCategory.builder().name("스키").build();
        entityManager.persist(category);
        var type = ActivityType.builder().category(category).name("스키").build();
        entityManager.persist(type);
        entityManager.persist(PlaceActivity.builder().place(place).activityType(type).environmentType("OUTDOOR").build());
        entityManager.flush();
        return place;
    }

    private SourceRecord sourceFor(Place place) {
        return sources.saveAndFlush(SourceRecord.builder().place(place).type("OFFICIAL")
                .url("https://example.com/place").verifiedFields("address")
                .verifiedAt(LocalDateTime.of(2026, 11, 21, 0, 0)).build());
    }

    private PlaceNotice saveNotice(Place place, SourceRecord source, String title, PlacePublishStatus status) {
        return notices.saveAndFlush(PlaceNotice.builder().place(place).sourceRecord(source)
                .title(title).content("공지 본문").publishStatus(status).build());
    }

    private String noticePath(long placeId) {
        return "/api/v1/admin/places/" + placeId + "/notices";
    }

    private String noticeBody(String title, long sourceId) {
        return """
                {"title":"%s","content":"공지 본문","sourceRecordId":%d}
                """.formatted(title, sourceId);
    }

    private AuthTestClient login(String email, String password) throws Exception {
        var client = AuthTestClient.create(mvc);
        client.login(email, password);
        return client;
    }
}
