package com.daniellaera.gatewayservice.config;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.cloud.gateway.filter.ratelimit.KeyResolver;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

import java.net.InetSocketAddress;

public class RateLimiterConfigTest {

    private RateLimiterConfig rateLimiterConfig;
    private KeyResolver keyResolver;

    @BeforeEach
    void setUp() {
        rateLimiterConfig = new RateLimiterConfig();
        keyResolver = rateLimiterConfig.userKeyResolver();
    }

    @Test
    public void keyResolver_shouldReturnTheUser_whateverTheToken() {
        assertKey("alice@test.com", "Bearer eyJhbGciOiJIUzI1NiJ9.one.x", "user:alice@test.com");
        // the same start of the token, as every token of one algorithm has, and another user
        assertKey("bob@test.com", "Bearer eyJhbGciOiJIUzI1NiJ9.two.y", "user:bob@test.com");
        // the same user after a refresh
        assertKey("alice@test.com", "Bearer eyJhbGciOiJIUzI1NiJ9.three.z", "user:alice@test.com");
    }

    private void assertKey(String user, String authorization, String expectedKey) {
        MockServerHttpRequest request = MockServerHttpRequest.get("/")
                .header(HttpHeaders.AUTHORIZATION, authorization)
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request).mutate()
                .principal(Mono.just(() -> user))
                .build();

        StepVerifier.create(keyResolver.resolve(exchange))
                .expectNext(expectedKey)
                .verifyComplete();
    }

    @Test
    public void keyResolver_shouldReturnIpAddress_whenAuthHeaderIsMissing() {
        String ip = "192.168.1.1";
        MockServerHttpRequest request = MockServerHttpRequest.get("/")
                .remoteAddress(new InetSocketAddress(ip, 8080))
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        Mono<String> keyMono = keyResolver.resolve(exchange);

        StepVerifier.create(keyMono)
                .expectNext(ip)
                .verifyComplete();
    }

    @Test
    public void keyResolver_shouldReturnAnonymous_whenAuthHeaderAndRemoteAddressAreMissing() {
        MockServerHttpRequest request = MockServerHttpRequest.get("/")
                .build();

        ServerWebExchange exchange = MockServerWebExchange.from(request);

        Mono<String> keyMono = keyResolver.resolve(exchange);

        StepVerifier.create(keyMono)
                .expectNext("anonymous")
                .verifyComplete();
    }
}
