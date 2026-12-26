package com.daniellaera.orderservice.adapter.in.web.dto;

import com.daniellaera.orderservice.domain.model.StatsPeriod;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * GET /orders/stats. Periods are [from, to); the current one never reaches past the time of the answer.
 *
 * @param bucket HOUR for a period within one day, else DAY; the series has one entry per bucket, zeros included
 */
public record OrderStatsDTO(
        String zone,
        StatsPeriod.Bucket bucket,
        Figures current,
        Figures previous,
        List<Bucket> series,
        List<Product> topProducts,
        Stuck stuckOrders
) {

    /** confirmationRate is a fraction (0 to 1). It and averageOrderValue are null when there is nothing to divide by. */
    public record Figures(Instant from, Instant to, long placed, long confirmed, long cancelled, long pending,
                          BigDecimal revenue, BigDecimal confirmationRate, BigDecimal averageOrderValue,
                          long confirmedWithoutAmount) {}

    public record Bucket(Instant start, BigDecimal revenue, long confirmed, long cancelled, long pending) {}

    public record Product(String productName, long units, BigDecimal revenue) {}

    /** Orders still PENDING long after the saga should have ended, whatever the period: all counted, the oldest listed. */
    public record Stuck(long count, List<StuckOrder> oldest) {}

    public record StuckOrder(Long id, String userEmail, BigDecimal totalAmount, Instant placedAt) {}
}
