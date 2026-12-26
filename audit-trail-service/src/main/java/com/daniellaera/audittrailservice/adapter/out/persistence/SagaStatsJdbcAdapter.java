package com.daniellaera.audittrailservice.adapter.out.persistence;

import com.daniellaera.audittrailservice.domain.model.AuditEventType;
import com.daniellaera.audittrailservice.domain.model.SagaFlow;
import com.daniellaera.audittrailservice.domain.model.SagaIncident;
import com.daniellaera.audittrailservice.domain.model.SagaIncidents;
import com.daniellaera.audittrailservice.domain.model.StatsPeriod;
import com.daniellaera.audittrailservice.domain.port.out.SagaStatsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

/**
 * One pass over the period's saga events, grouped by order and then counted. An event belongs to the order of its
 * correlation id or, before that existed, to the one findTimeline would match it with: order and payment events by
 * their entity, STOCK_RESTORED by its payload. STOCK_DEDUCTED of that time names no order: the stock was reserved when
 * the order was paid or its stock released, and otherwise it is not known. created_at is UTC.
 */
@Component
@RequiredArgsConstructor
public class SagaStatsJdbcAdapter implements SagaStatsRepository {

    // Each service sends its own events, so another's may be recorded just before ORDER_CREATED
    private static final Duration RECORDED_EARLY = Duration.ofHours(1);

    // COLLATE "C": orders are grouped by comparing bytes, several times faster than by the rules of a language
    private static final String FLOW = """
            WITH saga AS (
                SELECT coalesce(correlation_id,
                                CASE WHEN event_type = 'STOCK_RESTORED' THEN substring(payload FROM '"orderId":([0-9]+),')
                                     WHEN entity_type IN ('ORDER', 'PAYMENT') THEN entity_id
                                END) COLLATE "C" AS order_id,
                       event_type, created_at, correlation_id IS NOT NULL AS correlated
                FROM audit_events
                WHERE event_type IN ('ORDER_CREATED', 'STOCK_DEDUCTED', 'STOCK_RESTORED', 'PAYMENT_SUCCEEDED',
                                     'PAYMENT_FAILED', 'PAYMENT_REFUNDED', 'ORDER_CONFIRMED', 'ORDER_CANCELLED')
                  AND created_at >= :scanFrom
            ), orders AS (
                SELECT min(created_at) FILTER (WHERE event_type = 'ORDER_CREATED')                          AS placed_at,
                       bool_or(correlated AND event_type = 'ORDER_CREATED')                                 AS complete,
                       bool_or(event_type = 'STOCK_DEDUCTED')                                               AS reserved,
                       bool_or(event_type = 'STOCK_RESTORED')                                               AS released,
                       bool_or(event_type = 'PAYMENT_SUCCEEDED')                                            AS paid,
                       bool_or(event_type = 'PAYMENT_FAILED')                                               AS failed,
                       bool_or(event_type = 'PAYMENT_REFUNDED')                                             AS refunded,
                       bool_or(event_type = 'ORDER_CONFIRMED')                                              AS confirmed,
                       bool_or(event_type = 'ORDER_CANCELLED')                                              AS cancelled,
                       min(created_at) FILTER (WHERE event_type IN ('ORDER_CONFIRMED', 'ORDER_CANCELLED'))  AS finished_at
                FROM saga
                WHERE order_id IS NOT NULL
                GROUP BY order_id
            ), placed AS (
                SELECT *, reserved OR paid OR released AS had_stock,
                       extract(epoch FROM greatest(finished_at, placed_at) - placed_at)
                           * CASE WHEN finished_at IS NOT NULL THEN 1 END AS seconds
                FROM orders
                WHERE placed_at >= :from AND placed_at < :to
            )
            SELECT count(*)                                              AS placed,
                   count(*) FILTER (WHERE had_stock)                     AS reserved,
                   count(*) FILTER (WHERE paid)                          AS paid,
                   count(*) FILTER (WHERE confirmed)                     AS confirmed,
                   count(*) FILTER (WHERE failed AND NOT had_stock AND complete) AS rejected,
                   count(*) FILTER (WHERE failed AND had_stock)          AS failed,
                   count(*) FILTER (WHERE released)                      AS released,
                   count(*) FILTER (WHERE refunded)                      AS refunded,
                   count(*) FILTER (WHERE cancelled)                     AS cancelled,
                   count(*) FILTER (WHERE finished_at IS NULL)           AS in_progress,
                   count(seconds)                                        AS finished,
                   percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds)  AS median,
                   percentile_cont(0.95) WITHIN GROUP (ORDER BY seconds) AS p95,
                   count(*) FILTER (WHERE NOT had_stock AND NOT complete) AS unknown_stock,
                   min(placed_at) FILTER (WHERE complete)                AS complete_from
            FROM placed""";

    private final JdbcClient jdbcClient;

    @Override
    public SagaFlow flowOf(StatsPeriod period) {
        return jdbcClient.sql(FLOW)
                .param("scanFrom", utc(period.from().minus(RECORDED_EARLY)))
                .param("from", utc(period.from()))
                .param("to", utc(period.to()))
                .query((rs, row) -> new SagaFlow(rs.getLong("placed"), rs.getLong("reserved"), rs.getLong("paid"),
                        rs.getLong("confirmed"), rs.getLong("rejected"), rs.getLong("failed"), rs.getLong("released"),
                        rs.getLong("refunded"), rs.getLong("cancelled"), rs.getLong("in_progress"),
                        rs.getLong("finished"), rs.getObject("median", Double.class), rs.getObject("p95", Double.class),
                        rs.getLong("unknown_stock"), instant(rs.getObject("complete_from", LocalDateTime.class))))
                .single();
    }

    @Override
    public SagaIncidents incidentsIn(StatsPeriod period, int limit) {
        List<String> types = SagaIncident.TYPES.stream().map(Enum::name).toList();
        String recorded = " FROM audit_events WHERE event_type IN (:types) AND created_at >= :from AND created_at < :to ";
        long count = jdbcClient.sql("SELECT count(*)" + recorded)
                .param("types", types).param("from", utc(period.from())).param("to", utc(period.to()))
                .query(Long.class).single();
        List<SagaIncident> latest = jdbcClient.sql("""
                        SELECT id, event_type, created_at,
                               coalesce(correlation_id, CASE WHEN entity_type IN ('ORDER', 'PAYMENT')
                                                              AND entity_id ~ '^[0-9]+$' THEN entity_id END) AS order_id
                        """ + recorded + "ORDER BY created_at DESC, id DESC LIMIT :limit")
                .param("types", types).param("from", utc(period.from())).param("to", utc(period.to()))
                .param("limit", limit)
                .query((rs, row) -> new SagaIncident(rs.getLong("id"), AuditEventType.valueOf(rs.getString("event_type")),
                        rs.getString("order_id"), instant(rs.getObject("created_at", LocalDateTime.class))))
                .list();
        return new SagaIncidents(count, latest);
    }

    private static LocalDateTime utc(Instant instant) {
        return LocalDateTime.ofInstant(instant, ZoneOffset.UTC);
    }

    private static Instant instant(LocalDateTime utc) {
        return utc != null ? utc.toInstant(ZoneOffset.UTC) : null;
    }
}
