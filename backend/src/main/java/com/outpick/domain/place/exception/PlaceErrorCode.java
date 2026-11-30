package com.outpick.domain.place.exception;

import com.outpick.global.error.ErrorCode;
import lombok.Getter;
import org.springframework.http.HttpStatus;

@Getter
public enum PlaceErrorCode {
    PLACE_NOT_FOUND(HttpStatus.NOT_FOUND, "장소를 찾을 수 없습니다."),
    OPERATING_CHANGE_NOT_FOUND(HttpStatus.NOT_FOUND, "검수 후보를 찾을 수 없습니다."),
    OPERATING_CHANGE_ALREADY_RESOLVED(HttpStatus.CONFLICT, "이미 처리한 검수 후보입니다."),
    OPERATING_CHANGE_STALE(HttpStatus.CONFLICT, "현재 공개 값이 검수 후보의 이전 값과 다릅니다. 반려한 뒤 최신 정보를 다시 수집해 주세요."),
    OPERATING_CHANGE_NOT_PUBLIC(HttpStatus.CONFLICT, "공개된 장소의 변경만 승인할 수 있습니다."),
    OPERATING_CHANGE_REJECTION_REASON_REQUIRED(HttpStatus.BAD_REQUEST, "반려 사유를 입력해 주세요."),
    PLACE_REPORT_ALREADY_RESOLVED(HttpStatus.CONFLICT, "이미 처리된 제보입니다."),
    PLACE_REPORT_NOT_FOUND(HttpStatus.NOT_FOUND, "제보를 찾을 수 없습니다."),
    PLACE_NOT_DRAFT(HttpStatus.CONFLICT, "초안 상태의 장소만 수정할 수 있습니다."),
    PLACE_INVALID_ACTIVITY_TYPE(HttpStatus.BAD_REQUEST, "존재하지 않는 종목이 포함되어 있습니다."),
    PLACE_NOTICE_NOT_FOUND(HttpStatus.NOT_FOUND, "해당 장소에서 공지를 찾을 수 없습니다."),
    PLACE_NOTICE_NOT_DRAFT(HttpStatus.CONFLICT, "초안 상태의 공지만 수정할 수 있습니다."),
    PLACE_NOTICE_INVALID_SOURCE(HttpStatus.BAD_REQUEST, "해당 장소에서 공지에 연결할 출처를 찾을 수 없습니다."),
    PLACE_NOTICE_UNVERIFIED_SOURCE(HttpStatus.BAD_REQUEST, "공지를 공개하려면 확인일이 있는 출처를 연결해 주세요."),
    PLACE_NOTICE_INCOMPLETE(HttpStatus.BAD_REQUEST, "공지를 공개하려면 제목, 본문과 유효기간을 확인해 주세요."),
    PLACE_NOTICE_PLACE_NOT_PUBLISHED(HttpStatus.CONFLICT, "공개된 장소에만 공지를 공개할 수 있습니다."),
    PLACE_NOTICE_DRAFT_CANNOT_BE_HIDDEN(HttpStatus.CONFLICT, "초안은 숨길 수 없습니다."),
    PLACE_NOTICE_PUBLICATION_REQUEST_REQUIRED(HttpStatus.BAD_REQUEST, "작성과 동시에 공개하려면 공개 요청 ID가 필요합니다.");

    private final ErrorCode errorCode;

    PlaceErrorCode(HttpStatus status, String message) {
        errorCode = new ErrorCode(status, name(), message);
    }
}
