package com.daniellaera.orderservice.adapter.in.messaging;

import java.math.BigDecimal;

/** reason: why inventory rejected the order; absent for any other result, and in events from before ADR 21. */
public record PaymentEvent(Long orderId, String productName, Integer quantity, String status, BigDecimal price,
                           BigDecimal totalAmount, String userEmail, String reason) {

    /** An event without a reason. */
    public PaymentEvent(Long orderId, String productName, Integer quantity, String status, BigDecimal price,
                        BigDecimal totalAmount, String userEmail) {
        this(orderId, productName, quantity, status, price, totalAmount, userEmail, null);
    }
}
