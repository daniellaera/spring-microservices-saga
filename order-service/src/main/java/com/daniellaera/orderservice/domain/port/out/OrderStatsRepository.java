package com.daniellaera.orderservice.domain.port.out;

import com.daniellaera.orderservice.domain.model.OrderBucket;
import com.daniellaera.orderservice.domain.model.OrderTotals;
import com.daniellaera.orderservice.domain.model.ProductSales;
import com.daniellaera.orderservice.domain.model.StuckOrders;

import java.time.Instant;
import java.util.List;

/** Figures over the stored orders, aggregated where they are stored. Every period is [from, to). */
public interface OrderStatsRepository {

    OrderTotals totals(Instant from, Instant to);

    /** One bucket per start, in order, zeros included; the last bucket ends at to. */
    List<OrderBucket> series(List<Instant> bucketStarts, Instant to);

    /** By revenue, highest first. An order from before order_items counts with its own product and quantity. */
    List<ProductSales> topProducts(Instant from, Instant to, int limit);

    /** PENDING orders placed before the given instant, the oldest first. */
    StuckOrders pendingSince(Instant placedBefore, int limit);
}
