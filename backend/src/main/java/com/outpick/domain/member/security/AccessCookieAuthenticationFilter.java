package com.outpick.domain.member.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.filter.OncePerRequestFilter;

public class AccessCookieAuthenticationFilter extends OncePerRequestFilter {
    private final AuthTokenService tokens;
    private final SecurityContextRepository contexts;

    public AccessCookieAuthenticationFilter(AuthTokenService tokens, SecurityContextRepository contexts) {
        this.tokens = tokens;
        this.contexts = contexts;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        tokens.authenticate(AuthTokenService.cookie(request, AuthTokenService.ACCESS_COOKIE))
                .ifPresent(access -> {
                    var member = access.member();
                    var principal = new MemberPrincipal(member.getId(), member.getAuthVersion(), access.expiresAt());
                    var authentication = new UsernamePasswordAuthenticationToken(principal, null,
                            List.of(new SimpleGrantedAuthority("ROLE_" + member.getRole().name())));
                    var context = SecurityContextHolder.createEmptyContext();
                    context.setAuthentication(authentication);
                    SecurityContextHolder.setContext(context);
                    // SSE 완료 시 같은 요청의 비동기 디스패치에서도 인증 정보를 사용한다.
                    contexts.saveContext(context, request, response);
                });
        chain.doFilter(request, response);
    }
}
