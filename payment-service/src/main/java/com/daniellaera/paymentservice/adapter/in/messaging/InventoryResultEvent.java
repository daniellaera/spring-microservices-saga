package com.daniellaera.paymentservice.adapter.in.messaging;

import java.math.BigDecimal;
import java.util.List;

public record InventoryResultEvent(
        Long orderId,
        String status,
        String productName,
        Integer quantity,
        BigDecimal price,
        BigDecimal totalAmount,
        String userEmail,
        String paymentIntentId,
        List<OrderItemEvent> items,
        // why inventory rejected the order; absent when it approved it, and in events from before ADR 21
        String reason
) {

    /** An event without a reason. */
    public InventoryResultEvent(Long orderId, String status, String productName, Integer quantity, BigDecimal price,
                                BigDecimal totalAmount, String userEmail, String paymentIntentId,
                                List<OrderItemEvent> items) {
        this(orderId, status, productName, quantity, price, totalAmount, userEmail, paymentIntentId, items, null);
    }
}
