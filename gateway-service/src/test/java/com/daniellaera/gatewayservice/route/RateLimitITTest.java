package com.daniellaera.gatewayservice.route;

import com.github.tomakehurst.wiremock.client.WireMock;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.assertj.core.api.Assertions.assertThat;

/** The rate limit through a real Redis: 10 requests/s with bursts of 20, for each user. */
class RateLimitITTest extends RouteITSupport {

    @BeforeAll
    static void pointTheOrderRoutesAtTheStub() {
        System.setProperty("ORDER_SERVICE_URI", backend.baseUrl());
    }

    @AfterAll
    static void clearOrderServiceUri() {
        System.clearProperty("ORDER_SERVICE_URI");
    }

    @Test
    void aUserOverTheLimit_doesNotUseUpAnotherUsers_evenWithANewToken() {
        backend.stubFor(WireMock.get(WireMock.urlEqualTo("/orders/my")).willReturn(WireMock.okJson("{}")));
        String greedy = token("greedy@test.com", "USER");
        String quiet = token("quiet@test.com", "USER");
        call(greedy); // the first request opens the connections: not part of the burst

        assertThat(exhaust(greedy)).as("greedy@test.com ran into the limit").isTrue();

        assertThat(call(quiet)).isEqualTo(HttpStatus.OK.value());
        // the limit follows the user, not the token: refreshing it does not reset it
        assertThat(exhaust(token("greedy@test.com", "USER"))).isTrue();
    }

    private boolean exhaust(String token) {
        for (int i = 0; i < 200; i++) {
            if (call(token) == HttpStatus.TOO_MANY_REQUESTS.value()) {
                return true;
            }
        }
        return false;
    }

    private int call(String token) {
        return client().get().uri("/orders/my")
                .header("Authorization", "Bearer " + token)
                .exchange()
                .returnResult(Void.class)
                .getStatus().value();
    }
}
