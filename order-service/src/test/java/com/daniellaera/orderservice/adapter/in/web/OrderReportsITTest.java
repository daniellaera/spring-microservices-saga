package com.daniellaera.orderservice.adapter.in.web;

import com.daniellaera.orderservice.TestcontainersConfiguration;
import com.daniellaera.orderservice.adapter.out.persistence.OrderJpaRepository;
import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.port.in.ApplyPaymentResultUseCase;
import com.daniellaera.orderservice.domain.port.in.PaymentResult;
import com.daniellaera.orderservice.domain.port.in.PlaceOrderCommand;
import com.daniellaera.orderservice.domain.port.in.PlaceOrderUseCase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The admin dashboard's endpoints from HTTP to the database and back: figures, filters, export and live stream. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "order.export.max-orders=2")
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
class OrderReportsITTest {

    @LocalServerPort
    private int port;
    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private OrderJpaRepository orderRepository;
    @Autowired
    private PlaceOrderUseCase placeOrder;
    @Autowired
    private ApplyPaymentResultUseCase applyPaymentResult;
    @Autowired
    private TransactionTemplate transaction;

    private final HttpClient http = HttpClient.newHttpClient();
    private final List<InputStream> streams = new ArrayList<>();

    @BeforeEach
    void noOrders() {
        orderRepository.deleteAll();
    }

    @AfterEach
    void closeStreams() throws Exception {
        for (InputStream stream : streams) {
            stream.close();
        }
        http.shutdownNow();
    }

    @Test
    void stats_ofToday() throws Exception {
        Order confirmed = place("a@example.com", "iPhone", "100.00");
        applyPaymentResult.applyPaymentResult(result(confirmed, true));
        applyPaymentResult.applyPaymentResult(result(place("b@example.com", "iPad", "40.00"), false));
        place("c@example.com", "Case", "5.00");

        mockMvc.perform(get("/orders/stats").param("from", Instant.now().minus(1, ChronoUnit.HOURS).toString())
                        .param("to", Instant.now().plus(1, ChronoUnit.HOURS).toString()).param("zone", "UTC"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.zone").value("UTC"))
                .andExpect(jsonPath("$.current.placed").value(3))
                .andExpect(jsonPath("$.current.confirmed").value(1))
                .andExpect(jsonPath("$.current.cancelled").value(1))
                .andExpect(jsonPath("$.current.pending").value(1))
                .andExpect(jsonPath("$.current.revenue").value(100.00))
                .andExpect(jsonPath("$.current.confirmationRate").value(0.5))
                .andExpect(jsonPath("$.current.averageOrderValue").value(100.00))
                .andExpect(jsonPath("$.previous.placed").value(0))
                .andExpect(jsonPath("$.previous.confirmationRate").value(nullValue()))
                .andExpect(jsonPath("$.topProducts[0].productName").value("iPhone"))
                .andExpect(jsonPath("$.stuckOrders.count").value(0));
    }

    @Test
    void theList_isFilteredAndSorted_andTellsWhenAnOrderWasPlacedWithItsOffset() throws Exception {
        Order cheap = place("a@example.com", "iPad", "40.00");
        Order dear = place("a@example.com", "iPhone", "100.00");
        place("b@example.com", "iPhone", "70.00");

        mockMvc.perform(get("/orders").param("q", "a@example").param("status", "PENDING").param("sort", "total,desc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].id", contains(dear.id().intValue(), cheap.id().intValue())))
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].placedAt", endsWith("Z")));
    }

    @Test
    void theExport_isADownload_thatSaysWhenItIsIncomplete() throws Exception {
        place("=cmd@example.com", "iPhone", "1.00");
        place("b@example.com", "iPad", "2.00");

        mockMvc.perform(get("/orders/export").param("sort", "total,asc"))
                .andExpect(status().isOk())
                .andExpect(content().contentType("text/csv;charset=UTF-8"))
                .andExpect(header().string("Content-Disposition", "attachment; filename=\"orders.csv\""))
                .andExpect(header().string("X-Export-Truncated", "false"))
                .andExpect(result -> assertThat(result.getResponse().getContentAsString().lines()).hasSize(3)
                        .element(1).asString().contains(",'=cmd@example.com,1 x iPhone,1.00,"));

        place("c@example.com", "Case", "3.00");
        mockMvc.perform(get("/orders/export"))
                .andExpect(header().string("X-Export-Truncated", "true"))
                .andExpect(result -> assertThat(result.getResponse().getContentAsString().lines()).hasSize(3));
    }

    @Test
    void theAdminStream_tellsEveryAdminTabOfEveryOrder_andACustomerOnlyOfTheirOwn() throws Exception {
        List<String> firstTab = open("/orders/stream/all", "admin@example.com");
        List<String> secondTab = open("/orders/stream/all", "admin@example.com");
        List<String> customer = open("/orders/stream", "a@example.com");

        Order order = place("a@example.com", "iPhone", "100.00");
        for (List<String> tab : List.of(firstTab, secondTab)) {
            await().untilAsserted(() -> assertThat(tab).anySatisfy(line -> assertThat(line)
                    .startsWith("data:{\"orderId\":" + order.id() + ",\"status\":\"PENDING\",\"userEmail\":\"a@example.com\",\"totalAmount\":100.00,\"placedAt\":\"")));
            assertThat(tab).contains("event:order-placed");
        }

        applyPaymentResult.applyPaymentResult(result(order, true));
        applyPaymentResult.applyPaymentResult(result(place("b@example.com", "iPad", "40.00"), true));
        for (List<String> tab : List.of(firstTab, secondTab)) {
            await().untilAsserted(() -> assertThat(tab).filteredOn("event:order-status-changed"::equals).hasSize(2));
        }
        // the customer's stream is what it always was
        await().untilAsserted(() -> assertThat(customer)
                .filteredOn(line -> !line.isEmpty() && !line.startsWith(":")).containsExactly(
                "event:order-update",
                "data:{\"orderId\":" + order.id() + ",\"status\":\"CONFIRMED\",\"userEmail\":\"a@example.com\"}"));
    }

    @Test
    void anOrderThatIsRolledBack_neverAppears() throws Exception {
        List<String> admin = open("/orders/stream/all", "admin@example.com");

        transaction.executeWithoutResult(status -> {
            place("rolled-back@example.com", "iPhone", "100.00");
            status.setRollbackOnly();
        });
        Order kept = place("kept@example.com", "iPhone", "100.00");

        // events keep their order: once the second order is there, the first would have been
        await().untilAsserted(() -> assertThat(admin).anyMatch(line -> line.contains("\"orderId\":" + kept.id())));
        assertThat(admin).noneMatch(line -> line.contains("rolled-back"));
    }

    private Order place(String email, String product, String price) {
        return placeOrder.placeOrder(new PlaceOrderCommand(email, null,
                List.of(new PlaceOrderCommand.Line(product, 1, new BigDecimal(price)))));
    }

    private static PaymentResult result(Order order, boolean success) {
        return new PaymentResult(order.id(), order.productName(), order.quantity(),
                success ? "SUCCESS" : "FAILED", order.price(), order.totalAmount(), order.userEmail());
    }

    // the lines the browser receives, read as they come. The answer starts at once, not with the first event
    private List<String> open(String path, String email) throws Exception {
        HttpResponse<InputStream> response = http.send(HttpRequest.newBuilder(
                        URI.create("http://localhost:" + port + path))
                .header("X-User-Email", email).header("Accept", "text/event-stream")
                .timeout(Duration.ofSeconds(5)).build(),
                HttpResponse.BodyHandlers.ofInputStream());
        assertThat(response.statusCode()).isEqualTo(200);
        streams.add(response.body());
        List<String> lines = new CopyOnWriteArrayList<>();
        Thread.ofVirtual().start(() -> new BufferedReader(new InputStreamReader(response.body()))
                .lines().forEach(lines::add));
        return lines;
    }
}
