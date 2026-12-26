package com.daniellaera.orderservice.domain.model;

import java.time.Instant;

/**
 * The filters of the all-orders list and its export, every one optional: q is an order id, or a case-insensitive part
 * of the customer's email or of a product name; [from, to) is the time the order was placed.
 */
public record OrderFilter(OrderStatus status, String q, Instant from, Instant to) {

    public static OrderFilter none() {
        return new OrderFilter(null, null, null, null);
    }
}
