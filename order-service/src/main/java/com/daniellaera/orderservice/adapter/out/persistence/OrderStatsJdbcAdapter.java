package com.daniellaera.orderservice.adapter.out.persistence;

import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderBucket;
import com.daniellaera.orderservice.domain.model.OrderStatus;
import com.daniellaera.orderservice.domain.model.OrderTotals;
import com.daniellaera.orderservice.domain.model.ProductSales;
import com.daniellaera.orderservice.domain.model.StuckOrders;
import com.daniellaera.orderservice.domain.port.out.OrderStatsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

/**
 * The dashboard's figures, aggregated by PostgreSQL. A status is the order's status now, whatever the period; an
 * order's amount is its total_amount, 0 when it is NULL (the oldest orders).
 */
@Component
@RequiredArgsConstructor
public class OrderStatsJdbcAdapter implements OrderStatsRepository {

    private final JdbcClient jdbcClient;
    private final OrderJpaRepository orderJpaRepository;

    @Override
    public OrderTotals totals(Instant from, Instant to) {
        return jdbcClient.sql("""
                        SELECT count(*)                                                                  AS placed,
                               count(*) FILTER (WHERE status = 'CONFIRMED')                              AS confirmed,
                               count(*) FILTER (WHERE status = 'CANCELLED')                              AS cancelled,
                               count(*) FILTER (WHERE status = 'PENDING')                                AS pending,
                               coalesce(sum(total_amount) FILTER (WHERE status = 'CONFIRMED'), 0)        AS revenue,
                               count(*) FILTER (WHERE status = 'CONFIRMED' AND total_amount IS NULL)     AS without_amount
                        FROM orders
                        WHERE created_at >= :from AND created_at < :to""")
                .param("from", UtcTimestamps.toColumn(from))
                .param("to", UtcTimestamps.toColumn(to))
                .query((rs, row) -> new OrderTotals(rs.getLong("placed"), rs.getLong("confirmed"),
                        rs.getLong("cancelled"), rs.getLong("pending"), rs.getBigDecimal("revenue"),
                        rs.getLong("without_amount")))
                .single();
    }

    // width_bucket finds an order's bucket among the starts, so the time zone and its daylight-saving days are decided
    // once, in StatsPeriod, and not a second time by PostgreSQL's own zone data
    @Override
    public List<OrderBucket> series(List<Instant> bucketStarts, Instant to) {
        String starts = bucketStarts.stream()
                .map(start -> UtcTimestamps.toColumn(start).toString())
                .collect(Collectors.joining(",", "{", "}"));
        return jdbcClient.sql("""
                        SELECT bucket.start_at,
                               coalesce(placed.revenue, 0)   AS revenue,
                               coalesce(placed.confirmed, 0) AS confirmed,
                               coalesce(placed.cancelled, 0) AS cancelled,
                               coalesce(placed.pending, 0)   AS pending
                        FROM unnest(CAST(:starts AS timestamp[])) WITH ORDINALITY AS bucket(start_at, n)
                        LEFT JOIN (SELECT width_bucket(created_at, CAST(:starts AS timestamp[]))     AS n,
                                          sum(total_amount) FILTER (WHERE status = 'CONFIRMED')      AS revenue,
                                          count(*) FILTER (WHERE status = 'CONFIRMED')               AS confirmed,
                                          count(*) FILTER (WHERE status = 'CANCELLED')               AS cancelled,
                                          count(*) FILTER (WHERE status = 'PENDING')                 AS pending
                                   FROM orders
                                   WHERE created_at >= :from AND created_at < :to
                                   GROUP BY 1) placed ON placed.n = bucket.n
                        ORDER BY bucket.n""")
                .param("starts", starts)
                .param("from", UtcTimestamps.toColumn(bucketStarts.getFirst()))
                .param("to", UtcTimestamps.toColumn(to))
                .query((rs, row) -> new OrderBucket(
                        UtcTimestamps.fromColumn(rs.getObject("start_at", LocalDateTime.class)),
                        rs.getBigDecimal("revenue"), rs.getLong("confirmed"), rs.getLong("cancelled"),
                        rs.getLong("pending")))
                .list();
    }

    @Override
    public List<ProductSales> topProducts(Instant from, Instant to, int limit) {
        return jdbcClient.sql("""
                        WITH confirmed AS (SELECT id, product_name, quantity, total_amount
                                           FROM orders
                                           WHERE status = 'CONFIRMED' AND created_at >= :from AND created_at < :to),
                             sold AS (SELECT item.product_name, item.quantity, item.total_amount
                                      FROM confirmed
                                      JOIN order_items item ON item.order_id = confirmed.id
                                      UNION ALL
                                      SELECT product_name, quantity, total_amount
                                      FROM confirmed
                                      WHERE NOT EXISTS (SELECT 1 FROM order_items item WHERE item.order_id = confirmed.id))
                        SELECT product_name, sum(quantity) AS units, coalesce(sum(total_amount), 0) AS revenue
                        FROM sold
                        GROUP BY product_name
                        ORDER BY revenue DESC, units DESC, product_name
                        LIMIT :limit""")
                .param("from", UtcTimestamps.toColumn(from))
                .param("to", UtcTimestamps.toColumn(to))
                .param("limit", limit)
                .query((rs, row) -> new ProductSales(rs.getString("product_name"), rs.getLong("units"),
                        rs.getBigDecimal("revenue")))
                .list();
    }

    @Override
    public StuckOrders pendingSince(Instant placedBefore, int limit) {
        LocalDateTime before = UtcTimestamps.toColumn(placedBefore);
        List<Order> oldest = orderJpaRepository
                .findByStatusAndCreatedAtBeforeOrderByCreatedAtAscIdAsc(OrderStatus.PENDING, before, Limit.of(limit))
                .stream().map(OrderJpaMapper::toDomain).toList();
        return new StuckOrders(orderJpaRepository.countByStatusAndCreatedAtBefore(OrderStatus.PENDING, before), oldest);
    }
}
