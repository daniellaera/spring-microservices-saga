package com.daniellaera.gatewayservice.config;

import org.springframework.cloud.gateway.filter.ratelimit.KeyResolver;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import reactor.core.publisher.Mono;

import java.net.InetSocketAddress;

@Configuration
public class RateLimiterConfig {

    /**
     * One bucket per user: the authenticated email, which JwtWebFilter took from the verified token. (The start of the
     * token itself is its encoded header, the same for everyone, and the rest changes at every refresh.) A request
     * without a user falls back on its address.
     */
    @Bean
    public KeyResolver userKeyResolver() {
        return exchange -> exchange.getPrincipal()
                .map(user -> "user:" + user.getName())
                .switchIfEmpty(Mono.fromSupplier(() -> {
                    InetSocketAddress address = exchange.getRequest().getRemoteAddress();
                    return address != null ? address.getAddress().getHostAddress() : "anonymous";
                }));
    }
}
