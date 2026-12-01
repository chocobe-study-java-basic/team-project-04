package com.outpick.domain.member.security;

import java.io.Serializable;
import java.time.Instant;

public record MemberPrincipal(Long memberId, long authVersion, Instant accessExpiresAt) implements Serializable {
    private static final long serialVersionUID = 1L;
}
