package com.daniellaera.gatewayservice.route;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;

import java.io.IOException;
import java.net.ServerSocket;

/** GET /orders/stream while order-service is down (a restart): a 503 the browser reconnects after, not a 500. */
class OrderStreamRouteDownITTest extends RouteITSupport {

    @BeforeAll
    static void pointTheOrderRoutesAtAClosedPort() throws IOException {
        int closedPort;
        try (ServerSocket socket = new ServerSocket(0)) {
            closedPort = socket.getLocalPort();
        }
        System.setProperty("ORDER_SERVICE_URI", "http://localhost:" + closedPort);
    }

    @AfterAll
    static void clearOrderServiceUri() {
        System.clearProperty("ORDER_SERVICE_URI");
    }

    @ParameterizedTest
    @CsvSource({"/orders/stream, USER", "/orders/stream/all, ADMIN"})
    void streamWhileOrderServiceIsDown_isAnswered503ByTheOrderStreamFallback(String path, String role) {
        client().get().uri(path)
                .header("Authorization", "Bearer " + token("someone@test.com", role))
                .accept(MediaType.TEXT_EVENT_STREAM)
                .exchange()
                .expectStatus().isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
                .expectHeader().contentTypeCompatibleWith(MediaType.APPLICATION_JSON)
                .expectBody()
                .jsonPath("$.status").isEqualTo("503")
                .jsonPath("$.message").isEqualTo("Order updates are currently unavailable. Reconnecting shortly.");
    }
}
