package com.daniellaera.inventoryservice.adapter.in.messaging;

import com.daniellaera.inventoryservice.TestcontainersConfiguration;
import com.daniellaera.inventoryservice.adapter.out.messaging.InventoryResultEvent;
import com.daniellaera.inventoryservice.adapter.out.persistence.ProductJpaEntity;
import com.daniellaera.inventoryservice.adapter.out.persistence.StockReservationJpaEntity;
import com.daniellaera.inventoryservice.adapter.out.persistence.ProductJpaRepository;
import com.daniellaera.inventoryservice.adapter.out.persistence.StockReservationJpaRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import jakarta.persistence.EntityManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/**
 * Runs the order consumer against a real PostgreSQL to verify the transaction boundary:
 * stock check, reservation insert and deduction either all commit or all roll back.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
// Replaces the auto-configured KafkaTemplate<?, ?> (a field-level KafkaTemplate<String, String> mock would be a second
// bean, and @RetryableTopic needs a single KafkaTemplate for its dead-letter publishing). Same in the other ITs.
@MockitoBean(types = KafkaTemplate.class)
class OrderEventListenerITTest {

    @Autowired
    private OrderEventListener inventoryConsumer;

    @Autowired
    private ProductJpaRepository productRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private EntityManager entityManager;

    @MockitoSpyBean
    private StockReservationJpaRepository stockReservationRepository;

    @Autowired
    private KafkaTemplate<String, String> kafkaTemplate;

    @BeforeEach
    void setUp() {
        stockReservationRepository.deleteAll();
        productRepository.deleteAll();
        productRepository.save(product("MacBook Pro", 10, 1299.99));
        productRepository.save(product("AirPods", 5, 249.99));
    }

    @Test
    void reservationInsertFailure_rollsBackEarlierDeductionAndReservation() throws Exception {
        List<OrderItemEvent> items = List.of(
                new OrderItemEvent("MacBook Pro", 2, BigDecimal.valueOf(1299.99), BigDecimal.valueOf(2599.98)),
                new OrderItemEvent("AirPods", 3, BigDecimal.valueOf(249.99), BigDecimal.valueOf(749.97))
        );
        String message = objectMapper.writeValueAsString(new OrderEvent(100L, "MacBook Pro", 2,
                BigDecimal.valueOf(1299.99), BigDecimal.valueOf(3349.95), "user@test.com", null, items));

        // first reservation (MacBook) is written for real, the second (AirPods) fails —
        // by then the MacBook deduction has already been applied inside the transaction.
        // (callRealMethod is unavailable on an interface-backed spy, so persist directly.)
        AtomicInteger saves = new AtomicInteger();
        doAnswer(inv -> {
            if (saves.incrementAndGet() == 2) {
                throw new DataIntegrityViolationException("simulated reservation insert failure");
            }
            StockReservationJpaEntity reservation = inv.getArgument(0);
            entityManager.persist(reservation);
            return reservation;
        }).when(stockReservationRepository).save(any(StockReservationJpaEntity.class));

        // propagated to the container, which retries the order on the retry topics
        assertThatThrownBy(() -> inventoryConsumer.consumeOrder(message))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThat(quantityOf("MacBook Pro")).isEqualTo(10);
        assertThat(quantityOf("AirPods")).isEqualTo(5);
        assertThat(stockReservationRepository.findByOrderId(100L)).isEmpty();
        // nothing at all on Kafka: no inventory result, and no STOCK_DEDUCTED audit for the rolled-back deduction
        verify(kafkaTemplate, never()).send(anyString(), anyString());
    }

    @Test
    void redelivery_deductsStockOnceAndPublishesOnce() throws Exception {
        String message = objectMapper.writeValueAsString(new OrderEvent(101L, "MacBook Pro", 2,
                BigDecimal.valueOf(1299.99), BigDecimal.valueOf(2599.98), "user@test.com", "pi_123", null));

        inventoryConsumer.consumeOrder(message);
        inventoryConsumer.consumeOrder(message);

        assertThat(quantityOf("MacBook Pro")).isEqualTo(8);
        assertThat(stockReservationRepository.findByOrderId(101L)).hasSize(1);
        verify(kafkaTemplate, times(1)).send(eq("inventory-topic"), anyString());
        // the after-commit hook fired exactly once (audit publisher is @Async, hence the timeout)
        verify(kafkaTemplate, timeout(2000).times(1)).send(eq("audit-topic"), contains("STOCK_DEDUCTED"));
    }

    @Test
    void unknownProduct_rollsBackAndPublishesRejected() throws Exception {
        List<OrderItemEvent> items = List.of(
                new OrderItemEvent("MacBook Pro", 2, BigDecimal.valueOf(1299.99), BigDecimal.valueOf(2599.98)),
                new OrderItemEvent("Discontinued", 1, BigDecimal.TEN, BigDecimal.TEN)
        );
        String message = objectMapper.writeValueAsString(new OrderEvent(102L, "MacBook Pro", 2,
                BigDecimal.valueOf(1299.99), BigDecimal.valueOf(2609.98), "user@test.com", "pi_102", items));

        inventoryConsumer.consumeOrder(message);

        assertThat(quantityOf("MacBook Pro")).isEqualTo(10);
        assertThat(stockReservationRepository.findByOrderId(102L)).isEmpty();
        // REJECTED with the legacy quantity 0, so payment fails it and order-service cancels the order
        ArgumentCaptor<String> result = ArgumentCaptor.forClass(String.class);
        verify(kafkaTemplate).send(eq("inventory-topic"), result.capture());
        InventoryResultEvent published = objectMapper.readValue(result.getValue(), InventoryResultEvent.class);
        assertThat(published.orderId()).isEqualTo(102L);
        assertThat(published.status()).isEqualTo("REJECTED");
        assertThat(published.quantity()).isZero();
        assertThat(published.items()).hasSize(2);
        verify(kafkaTemplate, after(1000).never()).send(eq("audit-topic"), anyString());
    }

    @Test
    void tamperedPrice_reservesNothingAndPublishesTheReason() {
        InventoryResultEvent published = resultOf(new OrderEvent(103L, "MacBook Pro", 1, new BigDecimal("0.01"),
                new BigDecimal("20.00"), "user@test.com", "pi_103", List.of(
                        new OrderItemEvent("AirPods", 1, new BigDecimal("249.99"), new BigDecimal("249.99")),
                        new OrderItemEvent("MacBook Pro", 1, new BigDecimal("0.01"), new BigDecimal("0.01")))));

        assertThat(published.status()).isEqualTo("REJECTED");
        assertThat(published.reason()).isEqualTo("PRICE_MISMATCH");
        assertThat(published.paymentIntentId()).isEqualTo("pi_103"); // what payment-service refunds
        assertNothingReserved(103L);
    }

    // NUMERIC(10,2) in the database, a number with one decimal in the message
    @Test
    void thePriceInAnotherScale_isApproved() {
        ProductJpaEntity cable = productRepository.save(product("Cable", 10, 12.5));

        InventoryResultEvent published = resultOf(new OrderEvent(104L, cable.getName(), 2, new BigDecimal("12.5"),
                new BigDecimal("25"), "user@test.com", "pi_104", null));

        assertThat(published.status()).isEqualTo("APPROVED");
        assertThat(published.reason()).isNull();
    }

    // an event from before orders had prices, or one written by hand for a replay
    @Test
    void eventWithoutPrices_isRejectedNotAccepted() throws Exception {
        inventoryConsumer.consumeOrder("{\"orderId\":105,\"productName\":\"MacBook Pro\",\"quantity\":1,"
                + "\"userEmail\":\"user@test.com\",\"paymentIntentId\":\"pi_105\"}");

        InventoryResultEvent published = publishedResult();
        assertThat(published.status()).isEqualTo("REJECTED");
        assertThat(published.reason()).isEqualTo("PRICE_MISSING");
        assertNothingReserved(105L);
    }

    // used to fail on the reservation's unique constraint until it was dead-lettered, the order PENDING and paid
    @Test
    void theSameProductTwice_isRejectedNotDeadLettered() {
        OrderItemEvent line = new OrderItemEvent("AirPods", 1, new BigDecimal("249.99"), new BigDecimal("249.99"));

        InventoryResultEvent published = resultOf(new OrderEvent(106L, "AirPods", 1, new BigDecimal("249.99"),
                new BigDecimal("499.98"), "user@test.com", "pi_106", List.of(line, line)));

        assertThat(published.status()).isEqualTo("REJECTED");
        assertThat(published.reason()).isEqualTo("DUPLICATE_PRODUCT");
        assertNothingReserved(106L);
    }

    private InventoryResultEvent resultOf(OrderEvent order) {
        inventoryConsumer.consumeOrder(objectMapper.writeValueAsString(order));
        return publishedResult();
    }

    private InventoryResultEvent publishedResult() {
        ArgumentCaptor<String> result = ArgumentCaptor.forClass(String.class);
        verify(kafkaTemplate).send(eq("inventory-topic"), result.capture());
        return objectMapper.readValue(result.getValue(), InventoryResultEvent.class);
    }

    private void assertNothingReserved(long orderId) {
        assertThat(quantityOf("MacBook Pro")).isEqualTo(10);
        assertThat(quantityOf("AirPods")).isEqualTo(5);
        assertThat(stockReservationRepository.findByOrderId(orderId)).isEmpty();
        verify(kafkaTemplate, after(500).never()).send(eq("audit-topic"), anyString());
    }

    private int quantityOf(String name) {
        return productRepository.findByName(name).orElseThrow().getQuantity();
    }

    private static ProductJpaEntity product(String name, int quantity, double price) {
        ProductJpaEntity p = new ProductJpaEntity();
        p.setName(name);
        p.setQuantity(quantity);
        p.setPrice(BigDecimal.valueOf(price));
        return p;
    }
}
