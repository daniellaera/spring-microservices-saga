package com.daniellaera.audittrailservice.adapter.out.persistence;

import com.daniellaera.audittrailservice.TestcontainersConfiguration;
import com.daniellaera.audittrailservice.domain.model.AuditEventType;
import com.daniellaera.audittrailservice.domain.model.SagaFlow;
import com.daniellaera.audittrailservice.domain.model.SagaIncident;
import com.daniellaera.audittrailservice.domain.model.SagaIncidents;
import com.daniellaera.audittrailservice.domain.model.StatsPeriod;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

/**
 * The saga's figures against histories small enough to count by hand. The expected values were written from this
 * table, not from what the query answered. The period is 1 November 2026, UTC.
 *
 * <pre>
 *   order  placed    history                                                          final after
 *   1      00:00     2 products reserved, paid, confirmed                             1 s
 *   2      10:00     reserved, paid, confirmed                                        2 s
 *   3      10:01     reserved, payment failed, refunded, stock released, cancelled    3 s
 *   4      10:02     stock rejected (nothing reserved), refunded, cancelled           4 s
 *   5      23:59:55  reserved, paid, confirmed on 2 November                          10 s
 *   6      10:03     reserved, then nothing                                           in progress
 *   7      09:00     no correlation id: paid, confirmed                               5 s
 *   8      09:01     no correlation id: payment failed, stock released, cancelled     6 s
 *   9      31 October 23:59:59, confirmed on 1 November: another period
 *   10     2 November 00:00: another period
 *   11     09:02     no correlation id: payment failed, cancelled, no stock released  4 s
 * </pre>
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfiguration.class, SagaStatsJdbcAdapter.class})
class SagaStatsJdbcAdapterITTest {

    private static final StatsPeriod FIRST_OF_NOVEMBER = new StatsPeriod(
            Instant.parse("2026-11-01T00:00:00Z"), Instant.parse("2026-11-02T00:00:00Z"));

    @Autowired
    private SagaStatsJdbcAdapter adapter;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void empty() {
        jdbc.update("DELETE FROM audit_events");
    }

    @Test
    void flow_countsOrders_notEvents() {
        insertTheTable();

        SagaFlow flow = adapter.flowOf(FIRST_OF_NOVEMBER);

        assertThat(flow.placed()).isEqualTo(9);
        assertThat(flow.stockReserved()).as("1 once, 2, 3, 5, 6; 7 because it was paid, 8 because its stock was released")
                .isEqualTo(7);
        assertThat(flow.paid()).as("1, 2, 5, 7").isEqualTo(4);
        assertThat(flow.confirmed()).as("1, 2, 5, 7").isEqualTo(4);
        assertThat(flow.stockRejected()).as("4").isEqualTo(1);
        assertThat(flow.paymentFailed()).as("3, 8; 11 may have been out of stock").isEqualTo(2);
        assertThat(flow.stockReleased()).as("3, 8").isEqualTo(2);
        assertThat(flow.refunded()).as("3, 4").isEqualTo(2);
        assertThat(flow.cancelled()).as("3, 4, 8, 11").isEqualTo(4);
        assertThat(flow.inProgress()).as("6").isEqualTo(1);
        assertThat(flow.withoutStockData()).as("11").isEqualTo(1);
        assertThat(flow.completeFrom()).isEqualTo("2026-11-01T00:00:00Z");
    }

    @Test
    void durations_runFromPlacedToTheFinalStatus_evenPastTheEndOfThePeriod() {
        insertTheTable();

        SagaFlow flow = adapter.flowOf(FIRST_OF_NOVEMBER);

        // 1 2 3 4 4 5 6 10: the median is between the two 4s; 95 % is at 0.95 * 7 = 6.65, so 6 + 0.65 * (10 - 6)
        assertThat(flow.finished()).isEqualTo(8);
        assertThat(flow.medianSeconds()).isEqualTo(4.0);
        assertThat(flow.p95Seconds()).isCloseTo(8.6, within(1e-9));
    }

    @Test
    void withoutOrders_everythingIsZero_andThereIsNoDuration() {
        assertThat(adapter.flowOf(FIRST_OF_NOVEMBER))
                .isEqualTo(new SagaFlow(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, 0, null));
        assertThat(adapter.incidentsIn(FIRST_OF_NOVEMBER, 20)).isEqualTo(new SagaIncidents(0, List.of()));
    }

    @Test
    void anEventRecordedBeforeOrderCreated_stillCounts_andADurationIsNeverNegative() {
        event("STOCK_DEDUCTED", "PRODUCT", "3", "1", "2026-10-31T23:59:59.900");
        event("ORDER_CREATED", "ORDER", "1", "1", "2026-11-01T00:00:00.100");
        event("ORDER_CONFIRMED", "ORDER", "1", "1", "2026-11-01T00:00:00.050");

        SagaFlow flow = adapter.flowOf(FIRST_OF_NOVEMBER);

        assertThat(flow.stockReserved()).isEqualTo(1);
        assertThat(flow.medianSeconds()).isZero();
    }

    @Test
    void incidents_ofThePeriod_latestFirst_withTheOrderWhenTheEventKnowsIt() {
        event("PAYMENT_DEAD_LETTERED", "PAYMENT", "7", null, "2026-11-01T10:00:00");
        event("ORDER_DEAD_LETTERED", "ORDER", "", null, "2026-11-01T11:00:00");
        event("OUTBOX_EVENT_FAILED", "ORDER", "9", "9", "2026-11-01T12:00:00");
        event("PAYMENT_REFUND_FAILED", "PAYMENT", "10", "10", "2026-11-02T00:00:00"); // after the period
        event("PAYMENT_FAILED", "PAYMENT", "11", "11", "2026-11-01T13:00:00"); // the saga handles that itself

        SagaIncidents incidents = adapter.incidentsIn(FIRST_OF_NOVEMBER, 2);

        assertThat(incidents.count()).isEqualTo(3);
        assertThat(incidents.latest()).extracting(SagaIncident::eventType).containsExactly(
                AuditEventType.OUTBOX_EVENT_FAILED, AuditEventType.ORDER_DEAD_LETTERED);
        assertThat(incidents.latest()).extracting(SagaIncident::orderId).containsExactly("9", null);
        assertThat(incidents.latest().getFirst().recordedAt()).isEqualTo("2026-11-01T12:00:00Z");
        assertThat(adapter.incidentsIn(FIRST_OF_NOVEMBER, 20).latest().getLast().orderId()).isEqualTo("7");
    }

    private void insertTheTable() {
        event("ORDER_CREATED", "ORDER", "1", "1", "2026-11-01T00:00:00");
        event("STOCK_DEDUCTED", "PRODUCT", "3", "1", "2026-11-01T00:00:00.300");
        event("STOCK_DEDUCTED", "PRODUCT", "4", "1", "2026-11-01T00:00:00.300");
        event("PAYMENT_SUCCEEDED", "PAYMENT", "1", "1", "2026-11-01T00:00:00.600");
        event("ORDER_CONFIRMED", "ORDER", "1", "1", "2026-11-01T00:00:01");

        event("ORDER_CREATED", "ORDER", "2", "2", "2026-11-01T10:00:00");
        event("STOCK_DEDUCTED", "PRODUCT", "3", "2", "2026-11-01T10:00:01");
        event("PAYMENT_SUCCEEDED", "PAYMENT", "2", "2", "2026-11-01T10:00:01.500");
        event("ORDER_CONFIRMED", "ORDER", "2", "2", "2026-11-01T10:00:02");

        event("ORDER_CREATED", "ORDER", "3", "3", "2026-11-01T10:01:00");
        event("STOCK_DEDUCTED", "PRODUCT", "3", "3", "2026-11-01T10:01:01");
        event("PAYMENT_FAILED", "PAYMENT", "3", "3", "2026-11-01T10:01:02");
        event("PAYMENT_REFUNDED", "PAYMENT", "3", "3", "2026-11-01T10:01:02");
        event("STOCK_RESTORED", "PRODUCT", "3", "3", "2026-11-01T10:01:02.500");
        event("ORDER_CANCELLED", "ORDER", "3", "3", "2026-11-01T10:01:03");

        event("ORDER_CREATED", "ORDER", "4", "4", "2026-11-01T10:02:00");
        event("PAYMENT_FAILED", "PAYMENT", "4", "4", "2026-11-01T10:02:03");
        event("PAYMENT_REFUNDED", "PAYMENT", "4", "4", "2026-11-01T10:02:03");
        event("ORDER_CANCELLED", "ORDER", "4", "4", "2026-11-01T10:02:04");

        event("ORDER_CREATED", "ORDER", "5", "5", "2026-11-01T23:59:55");
        event("STOCK_DEDUCTED", "PRODUCT", "3", "5", "2026-11-01T23:59:56");
        event("PAYMENT_SUCCEEDED", "PAYMENT", "5", "5", "2026-11-02T00:00:04");
        event("ORDER_CONFIRMED", "ORDER", "5", "5", "2026-11-02T00:00:05");

        event("ORDER_CREATED", "ORDER", "6", "6", "2026-11-01T10:03:00");
        event("STOCK_DEDUCTED", "PRODUCT", "3", "6", "2026-11-01T10:03:01");

        event("ORDER_CREATED", "ORDER", "7", null, "2026-11-01T09:00:00");
        event("STOCK_DEDUCTED", "PRODUCT", "3", null, "2026-11-01T09:00:01");
        event("PAYMENT_SUCCEEDED", "PAYMENT", "7", null, "2026-11-01T09:00:02");
        event("ORDER_CONFIRMED", "ORDER", "7", null, "2026-11-01T09:00:05");

        event("ORDER_CREATED", "ORDER", "8", null, "2026-11-01T09:01:00");
        event("PAYMENT_FAILED", "PAYMENT", "8", null, "2026-11-01T09:01:04");
        event("STOCK_RESTORED", "PRODUCT", "3", null, "2026-11-01T09:01:05",
                "{\"id\":\"a\",\"orderId\":8,\"productName\":\"Lamp\",\"quantity\":1}");
        event("ORDER_CANCELLED", "ORDER", "8", null, "2026-11-01T09:01:06");

        event("ORDER_CREATED", "ORDER", "11", null, "2026-11-01T09:02:00");
        event("PAYMENT_FAILED", "PAYMENT", "11", null, "2026-11-01T09:02:03");
        event("ORDER_CANCELLED", "ORDER", "11", null, "2026-11-01T09:02:04");

        event("ORDER_CREATED", "ORDER", "9", "9", "2026-10-31T23:59:59");
        event("ORDER_CONFIRMED", "ORDER", "9", "9", "2026-11-01T00:00:01");
        event("ORDER_CREATED", "ORDER", "10", "10", "2026-11-02T00:00:00");
    }

    private void event(String type, String entityType, String entityId, String correlationId, String at) {
        event(type, entityType, entityId, correlationId, at, "{}");
    }

    private void event(String type, String entityType, String entityId, String correlationId, String at, String payload) {
        jdbc.update("""
                        INSERT INTO audit_events (event_type, user_email, entity_type, entity_id, payload, service_name,
                                                  created_at, correlation_id)
                        VALUES (?, 'buyer@example.com', ?, ?, ?, 'test', ?, ?)""",
                type, entityType, entityId, payload, LocalDateTime.parse(at), correlationId);
    }
}
