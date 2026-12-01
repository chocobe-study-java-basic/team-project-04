package com.outpick.domain.member.security;

public record MemberAuthenticationRevoked(long memberId, long authVersion) {
}
