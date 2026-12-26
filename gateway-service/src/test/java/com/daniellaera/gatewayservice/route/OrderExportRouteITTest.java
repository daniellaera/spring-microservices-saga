package com.daniellaera.gatewayservice.route;

import com.github.tomakehurst.wiremock.client.WireMock;
import com.github.tomakehurst.wiremock.http.Fault;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

/** GET /orders/export: many orders at the speed of the browser, next to the 1 s limit of the other /orders calls. */
class OrderExportRouteITTest extends RouteITSupport {

    @BeforeAll
    static void pointTheOrderRoutesAtTheStub() {
        System.setProperty("ORDER_SERVICE_URI", backend.baseUrl());
    }

    @AfterAll
    static void clearOrderServiceUri() {
        System.clearProperty("ORDER_SERVICE_URI");
    }

    @Test
    void anExportThatTakesLongerThanASecond_isDeliveredWhole() {
        String csv = "order_id\r\n1\r\n2\r\n";
        backend.stubFor(WireMock.get(WireMock.urlPathEqualTo("/orders/export"))
                .willReturn(WireMock.aResponse()
                        .withHeader(HttpHeaders.CONTENT_TYPE, "text/csv;charset=UTF-8")
                        .withBody(csv)
                        .withFixedDelay(1200)
                        .withChunkedDribbleDelay(3, 900)));

        client().get().uri("/orders/export?status=CONFIRMED")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token("admin@test.com", "ADMIN"))
                .exchange()
                .expectStatus().isOk()
                .expectBody(String.class).isEqualTo(csv);
    }

    @Test
    void exportsThatFail_doNotStopTheCustomersFromOrdering() {
        backend.stubFor(WireMock.get(WireMock.urlPathEqualTo("/orders/export"))
                .willReturn(WireMock.aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER)));
        backend.stubFor(WireMock.post(WireMock.urlPathEqualTo("/orders")).willReturn(WireMock.okJson("{\"id\":1}")));

        // more than the ten calls a breaker looks back on
        for (int i = 0; i < 12; i++) {
            client().get().uri("/orders/export")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token("admin@test.com", "ADMIN"))
                    .exchange()
                    .expectStatus().isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        }

        client().post().uri("/orders")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token())
                .exchange()
                .expectStatus().isOk();
    }
}
