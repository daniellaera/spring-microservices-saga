package com.daniellaera.orderservice.domain.model;

import java.util.List;

/** The figures of a period, next to those of the period before it. Stuck orders do not depend on the period. */
public record OrderStats(StatsPeriod period, OrderTotals totals, StatsPeriod previousPeriod, OrderTotals previousTotals,
                         List<OrderBucket> series, List<ProductSales> topProducts, StuckOrders stuck) {
}
