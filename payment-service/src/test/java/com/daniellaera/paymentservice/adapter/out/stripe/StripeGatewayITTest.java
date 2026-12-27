package com.daniellaera.paymentservice.adapter.out.stripe;

import com.daniellaera.paymentservice.adapter.in.web.GlobalExceptionHandler;
import com.daniellaera.paymentservice.adapter.in.web.StripePaymentController;
import com.daniellaera.paymentservice.application.CreatePaymentIntentService;
import com.daniellaera.paymentservice.application.VerifyPaymentService;
import com.daniellaera.paymentservice.config.StripeConfig;
import com.daniellaera.paymentservice.domain.model.IntentVerification;
import com.daniellaera.paymentservice.domain.model.PaymentGatewayUnavailableException;
import com.daniellaera.paymentservice.domain.model.PaymentRefund;
import com.daniellaera.paymentservice.domain.model.PaymentRefundRefusedException;
import com.daniellaera.paymentservice.domain.port.out.AuditTrail;
import com.github.tomakehurst.wiremock.client.WireMock;
import com.github.tomakehurst.wiremock.http.Fault;
import com.github.tomakehurst.wiremock.junit5.WireMockExtension;
import com.github.tomakehurst.wiremock.verification.LoggedRequest;
import com.stripe.Stripe;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.ParameterizedTest;
import java.math.BigDecimal;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Exercises the Stripe calls at the HTTP level: the real Stripe SDK talks to WireMock (Stripe.overrideApiBase), so the
 * exact requests sent to Stripe and the handling of its answers are pinned independently of how the code is
 * organised. The endpoints are driven through MockMvc so the assertions survive the move behind a gateway port.
 * Stripe's API base and key are global: both are restored after each test.
 */
class StripeGatewayITTest {

    @RegisterExtension
    static WireMockExtension stripe = WireMockExtension.newInstance()
            .options(wireMockConfig().dynamicPort())
            .build();

    private String previousApiKey;
    private StripePaymentGateway gateway;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        previousApiKey = Stripe.apiKey;
        Stripe.apiKey = "sk_test_wiremock";
        Stripe.overrideApiBase(stripe.baseUrl());

        StripeConfig stripeConfig = new StripeConfig();
        ReflectionTestUtils.setField(stripeConfig, "publishableKey", "pk_test_wiremock");
        gateway = new StripePaymentGateway();
        StripePaymentController controller = new StripePaymentController(
                new CreatePaymentIntentService(gateway, mock(AuditTrail.class)), new VerifyPaymentService(gateway),
                stripeConfig);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @AfterEach
    void tearDown() {
        Stripe.overrideApiBase(Stripe.LIVE_API_BASE);
        Stripe.apiKey = previousApiKey;
    }

    @Test
    void createIntent_sendsExactlyTheseParametersAndReturnsTheIntent() throws Exception {
        stripe.stubFor(WireMock.post(WireMock.urlEqualTo("/v1/payment_intents")).willReturn(WireMock.aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                        {"id":"pi_wm_1","object":"payment_intent","client_secret":"pi_wm_1_secret_abc",
                         "status":"requires_payment_method","amount":1999,"currency":"usd"}""")));

        mockMvc.perform(post("/payments/create-intent")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-User-Email", "user@test.com")
                        .content("{\"amount\":1999,\"currency\":\"usd\",\"productName\":\"MacBook Pro\"}"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {"clientSecret":"pi_wm_1_secret_abc","paymentIntentId":"pi_wm_1",
                         "status":"requires_payment_method","publishableKey":"pk_test_wiremock"}""", true));

        LoggedRequest request = singleRequest();
        assertThat(request.getMethod().getName()).isEqualTo("POST");
        assertThat(request.getUrl()).isEqualTo("/v1/payment_intents");
        assertThat(request.getHeader("Authorization")).isEqualTo("Bearer sk_test_wiremock");
        assertThat(formParameters(request)).isEqualTo(Map.of(
                "amount", "1999",
                "currency", "usd",
                "description", "Purchase: MacBook Pro",
                "automatic_payment_methods[enabled]", "true"));
    }

    @Test
    void createIntent_stripeError_returnsTheGeneric500() throws Exception {
        stripe.stubFor(WireMock.post(WireMock.urlEqualTo("/v1/payment_intents")).willReturn(WireMock.aResponse()
                .withStatus(402)
                .withHeader("Content-Type", "application/json")
                .withBody("""
                        {"error":{"type":"card_error","code":"card_declined","message":"Your card was declined."}}""")));

        mockMvc.perform(post("/payments/create-intent")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":1999,\"currency\":\"usd\",\"productName\":\"MacBook Pro\"}"))
                .andExpect(status().isInternalServerError())
                .andExpect(content().string("{\"status\":500,\"message\":\"Internal server error\"}"));
    }

    @Test
    void confirm_succeededIntent_isASuccess() throws Exception {
        stubRetrieve("pi_wm_1", "succeeded");

        mockMvc.perform(get("/payments/confirm/pi_wm_1"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"success\":true}", true));

        LoggedRequest request = singleRequest();
        assertThat(request.getMethod().getName()).isEqualTo("GET");
        assertThat(request.getUrl()).isEqualTo("/v1/payment_intents/pi_wm_1");
    }

    @Test
    void confirm_anyOtherStatus_isNotASuccess() throws Exception {
        stubRetrieve("pi_wm_2", "requires_payment_method");

        mockMvc.perform(get("/payments/confirm/pi_wm_2"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"success\":false}", true));
    }

    @Test
    void confirm_stripeError_isNotASuccess() throws Exception {
        stripe.stubFor(WireMock.get(WireMock.urlEqualTo("/v1/payment_intents/pi_missing")).willReturn(WireMock.aResponse()
                .withStatus(404)
                .withHeader("Content-Type", "application/json")
                .withBody("""
                        {"error":{"type":"invalid_request_error","code":"resource_missing",
                         "message":"No such payment_intent: 'pi_missing'"}}""")));

        mockMvc.perform(get("/payments/confirm/pi_missing"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"success\":false}", true));
    }

    @Test
    void verifyIntent_returnsStatusAmountAndCurrency() {
        stubRetrieve("pi_wm_3", "succeeded");

        assertThat(gateway.verifyIntent("pi_wm_3"))
                .contains(new IntentVerification("succeeded", 139_979L, "eur"));

        LoggedRequest request = singleRequest();
        assertThat(request.getMethod().getName()).isEqualTo("GET");
        assertThat(request.getUrl()).isEqualTo("/v1/payment_intents/pi_wm_3");
        assertThat(request.getHeader("Authorization")).isEqualTo("Bearer sk_test_wiremock");
    }

    // Stripe still reports such an intent as "succeeded", for its original amount: it paid for an order anyway
    @ParameterizedTest
    @CsvSource({
            "0,      false, false, true",
            "139979, true,  false, false",
            "1,      false, false, false",
            "0,      false, true,  false"
    })
    void verifyIntent_paysOnlyWhileTheMoneyIsStillThere(long amountRefunded, boolean refunded, boolean disputed, boolean pays) {
        stubSucceededWithCharge("pi_wm_charged", "pi_wm_charged");
        stripe.stubFor(WireMock.get(WireMock.urlEqualTo("/v1/charges/ch_wm_1")).willReturn(WireMock.aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("{\"id\":\"ch_wm_1\",\"object\":\"charge\",\"amount\":139979,\"amount_refunded\":" + amountRefunded
                        + ",\"refunded\":" + refunded + ",\"disputed\":" + disputed + "}")));

        assertThat(gateway.verifyIntent("pi_wm_charged")).hasValueSatisfying(intent -> {
            assertThat(intent.succeeded()).isTrue();
            assertThat(intent.pays(new BigDecimal("1399.79"), "eur")).isEqualTo(pays);
        });
    }

    @Test
    void verifyIntent_chargeUnavailable_isTemporary() {
        stubSucceededWithCharge("pi_wm_charged", "pi_wm_charged");
        stripe.stubFor(WireMock.get(WireMock.urlEqualTo("/v1/charges/ch_wm_1")).willReturn(WireMock.aResponse()
                .withStatus(500).withHeader("Content-Type", "application/json").withBody("{\"error\":{\"type\":\"api_error\"}}")));

        assertThatThrownBy(() -> gateway.verifyIntent("pi_wm_charged"))
                .isInstanceOf(PaymentGatewayUnavailableException.class);
    }

    // one order per intent is enforced on the id the customer sent: it has to be the intent's own
    @Test
    void verifyIntent_answeredWithAnotherId_isEmpty() {
        stubSucceededWithCharge("PI_wm_alias", "pi_wm_alias");

        assertThat(gateway.verifyIntent("PI_wm_alias")).isEmpty();
    }

    private static void stubSucceededWithCharge(String askedFor, String id) {
        stripe.stubFor(WireMock.get(WireMock.urlEqualTo("/v1/payment_intents/" + askedFor)).willReturn(WireMock.aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("{\"id\":\"" + id + "\",\"object\":\"payment_intent\",\"status\":\"succeeded\",\"amount\":139979,"
                        + "\"currency\":\"eur\",\"latest_charge\":\"ch_wm_1\"}")));
    }

    @Test
    void verifyIntent_stripeError_isEmpty() {
        stripe.stubFor(WireMock.get(WireMock.urlEqualTo("/v1/payment_intents/pi_missing")).willReturn(WireMock.aResponse()
                .withStatus(404)
                .withHeader("Content-Type", "application/json")
                .withBody("""
                        {"error":{"type":"invalid_request_error","code":"resource_missing",
                         "message":"No such payment_intent: 'pi_missing'"}}""")));

        assertThat(gateway.verifyIntent("pi_missing")).isEmpty();
    }

    @Test
    void verifyIntent_serverError_isTemporary() {
        stubRetrieveError("pi_wm_5xx", 500, "api_error", null);

        assertThatThrownBy(() -> gateway.verifyIntent("pi_wm_5xx"))
                .isInstanceOf(PaymentGatewayUnavailableException.class);
    }

    @Test
    void verifyIntent_rateLimited_isTemporary() {
        stubRetrieveError("pi_wm_429", 429, "invalid_request_error", "rate_limit");

        assertThatThrownBy(() -> gateway.verifyIntent("pi_wm_429"))
                .isInstanceOf(PaymentGatewayUnavailableException.class);
    }

    @Test
    void verifyIntent_noAnswer_isTemporary() {
        stripe.stubFor(WireMock.get(WireMock.urlEqualTo("/v1/payment_intents/pi_wm_reset"))
                .willReturn(WireMock.aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER)));

        assertThatThrownBy(() -> gateway.verifyIntent("pi_wm_reset"))
                .isInstanceOf(PaymentGatewayUnavailableException.class);
    }

    @Test
    void confirm_stripeUnavailable_isStillNotASuccess() throws Exception {
        stubRetrieveError("pi_wm_5xx", 500, "api_error", null);

        mockMvc.perform(get("/payments/confirm/pi_wm_5xx"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"success\":false}", true));
    }

    @Test
    void refund_refundsTheWholeIntentWithTheIdempotencyKey() {
        stripe.stubFor(WireMock.post(WireMock.urlEqualTo("/v1/refunds")).willReturn(WireMock.aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                        {"id":"re_wm_1","object":"refund","status":"succeeded","amount":139979,"currency":"eur",
                         "payment_intent":"pi_wm_1"}""")));

        assertThat(gateway.refund("pi_wm_1", "refund-order-42")).isEqualTo(new PaymentRefund("re_wm_1", "succeeded"));

        LoggedRequest request = singleRequest();
        assertThat(request.getMethod().getName()).isEqualTo("POST");
        assertThat(request.getUrl()).isEqualTo("/v1/refunds");
        assertThat(request.getHeader("Idempotency-Key")).isEqualTo("refund-order-42");
        assertThat(request.getHeader("Authorization")).isEqualTo("Bearer sk_test_wiremock");
        // no amount: the whole payment is refunded
        assertThat(formParameters(request)).isEqualTo(Map.of("payment_intent", "pi_wm_1"));
    }

    @Test
    void refund_alreadyRefunded_isNotAFailure() {
        stubRefundError(400, "invalid_request_error", "charge_already_refunded");

        assertThat(gateway.refund("pi_wm_1", "refund-order-42")).isEqualTo(PaymentRefund.alreadyRefunded());
    }

    @Test
    void refund_otherRefusal_carriesStripesCode() {
        stubRefundError(400, "invalid_request_error", "charge_disputed");

        assertThatThrownBy(() -> gateway.refund("pi_wm_1", "refund-order-42"))
                .isInstanceOfSatisfying(PaymentRefundRefusedException.class,
                        e -> assertThat(e.errorCode()).isEqualTo("charge_disputed"));
    }

    @Test
    void refund_serverError_isTemporary() {
        stubRefundError(500, "api_error", null);

        assertThatThrownBy(() -> gateway.refund("pi_wm_1", "refund-order-42"))
                .isInstanceOf(PaymentGatewayUnavailableException.class);
    }

    private static void stubRefundError(int httpStatus, String type, String code) {
        stripe.stubFor(WireMock.post(WireMock.urlEqualTo("/v1/refunds")).willReturn(WireMock.aResponse()
                .withStatus(httpStatus)
                .withHeader("Content-Type", "application/json")
                .withBody("{\"error\":{\"type\":\"" + type + "\"" + (code != null ? ",\"code\":\"" + code + "\"" : "")
                        + ",\"message\":\"Stripe says no\"}}")));
    }

    private static void stubRetrieveError(String id, int httpStatus, String type, String code) {
        stripe.stubFor(WireMock.get(WireMock.urlEqualTo("/v1/payment_intents/" + id)).willReturn(WireMock.aResponse()
                .withStatus(httpStatus)
                .withHeader("Content-Type", "application/json")
                .withBody("{\"error\":{\"type\":\"" + type + "\"" + (code != null ? ",\"code\":\"" + code + "\"" : "")
                        + ",\"message\":\"Stripe says no for now\"}}")));
    }

    // Retrieve answers carry amount and currency: payment-service checks both against the order
    private static void stubRetrieve(String id, String intentStatus) {
        stripe.stubFor(WireMock.get(WireMock.urlEqualTo("/v1/payment_intents/" + id)).willReturn(WireMock.aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("{\"id\":\"" + id + "\",\"object\":\"payment_intent\",\"status\":\"" + intentStatus
                        + "\",\"amount\":139979,\"currency\":\"eur\"}")));
    }

    private static LoggedRequest singleRequest() {
        List<LoggedRequest> requests = stripe.findAll(WireMock.anyRequestedFor(WireMock.anyUrl()));
        assertThat(requests).hasSize(1);
        return requests.get(0);
    }

    private static Map<String, String> formParameters(LoggedRequest request) {
        return Arrays.stream(request.getBodyAsString().split("&"))
                .map(pair -> pair.split("=", 2))
                .collect(Collectors.toMap(
                        pair -> URLDecoder.decode(pair[0], StandardCharsets.UTF_8),
                        pair -> URLDecoder.decode(pair[1], StandardCharsets.UTF_8)));
    }
}
