package com.daniellaera.gatewayservice.route;

import com.github.tomakehurst.wiremock.client.WireMock;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.reactive.server.WebTestClient;

import java.net.URI;

import static com.github.tomakehurst.wiremock.client.WireMock.any;
import static com.github.tomakehurst.wiremock.client.WireMock.anyRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.anyUrl;
import static com.github.tomakehurst.wiremock.client.WireMock.urlMatching;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * Who reaches which path, over HTTP through the real routes, with the stub playing the services behind the gateway.
 * What counts for a refused request is that no service ever saw it.
 */
class AdminRoutesITTest extends RouteITSupport {

    @BeforeAll
    static void pointTheRoutesAtTheStub() {
        for (String service : new String[]{"ORDER", "PAYMENT", "AUDIT", "INVENTORY"}) {
            System.setProperty(service + "_SERVICE_URI", backend.baseUrl());
        }
    }

    @AfterAll
    static void clearTheRoutes() {
        for (String service : new String[]{"ORDER", "PAYMENT", "AUDIT", "INVENTORY"}) {
            System.clearProperty(service + "_SERVICE_URI");
        }
    }

    @BeforeEach
    void theServicesAnswerEverything() {
        backend.stubFor(any(anyUrl()).atPriority(10).willReturn(WireMock.okJson("{}")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/orders", "/orders?page=0&size=10&status=PENDING", "/orders/stats?from=a&to=b&zone=UTC",
            "/orders/export", "/orders/stream/all", "/transactions", "/transactions/1", "/audit", "/audit/stats",
            "/audit/orders/1/timeline"})
    void adminEndpoints_answerAnAdmin_refuseAUserWith403_andAnonymousWith401(String path) {
        request(HttpMethod.GET, path, token("admin@test.com", "ADMIN")).expectStatus().isOk();
        assertThat(received()).isEqualTo(1);

        request(HttpMethod.GET, path, token("user@test.com", "USER")).expectStatus().isForbidden();
        request(HttpMethod.GET, path, null).expectStatus().isUnauthorized();
        assertThat(received()).isEqualTo(1);
    }

    @ParameterizedTest
    @CsvSource({
            // HEAD runs the GET handler
            "HEAD, /orders", "HEAD, /orders/stats", "HEAD, /orders/export", "HEAD, /transactions", "HEAD, /audit",
            // a trailing slash
            "GET, /orders/", "GET, /orders/stats/", "GET, /orders/export/", "GET, /orders/stream/all/", "GET, /audit/",
            "GET, /transactions/",
            // a double slash
            "GET, //orders", "GET, //orders/stats", "GET, /orders//stats", "GET, /orders//", "GET, //audit",
            // encoded characters: the service decodes them, so the rule must too
            "GET, /%6frders", "GET, /orders/st%61ts", "GET, /orders/%65xport", "GET, /orders/stream/%61ll",
            "GET, /%61udit", "GET, /%74ransactions", "GET, /orders%2Fstats", "GET, /orders/%2e/stats",
            // path parameters and dot segments
            "GET, /orders;a=b", "GET, /orders/stats;a=b", "GET, /orders/./stats", "GET, /orders/my/../stats",
            // the write rules are the same kind of rule
            "POST, /products", "POST, /%70roducts", "PUT, /products/1/restock", "PUT, /product%73/1/restock"
    })
    void noSpellingOfAnAdminPath_letsAUserThrough(String method, String path) {
        request(HttpMethod.valueOf(method), path, token("user@test.com", "USER")).expectStatus().is4xxClientError();

        assertThat(received()).as("requests that reached a service").isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"/orders/my", "/orders/42", "/orders/stream", "/products"})
    void theCustomersOwnEndpoints_stayOpenToAUser(String path) {
        request(HttpMethod.GET, path, token("user@test.com", "USER")).expectStatus().isOk();

        assertThat(received()).isEqualTo(1);
    }

    // the config server stub's requests are not the services'
    private static int received() {
        return backend.findAll(anyRequestedFor(urlMatching("(?!/gateway-service/).*"))).size();
    }

    // an absolute URI is sent as written: no normalizing, no second encoding
    private WebTestClient.ResponseSpec request(HttpMethod method, String path, String token) {
        return client().method(method).uri(URI.create("http://localhost:" + port + path))
                .headers(headers -> {
                    if (token != null) {
                        headers.setBearerAuth(token);
                    }
                })
                .exchange();
    }
}
