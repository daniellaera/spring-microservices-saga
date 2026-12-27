package com.daniellaera.orderservice.adapter.in.messaging;

import java.math.BigDecimal;

/** reason: why inventory rejected the order; absent for any other result, and in events from before 1.2.0. */
public record PaymentEvent(Long orderId, String productName, Integer quantity, String status, BigDecimal price,
                           BigDecimal totalAmount, String userEmail, String reason) {

    /** An event without a reason. */
    public PaymentEvent(Long orderId, String productName, Integer quantity, String status, BigDecimal price,
                        BigDecimal totalAmount, String userEmail) {
        this(orderId, productName, quantity, status, price, totalAmount, userEmail, null);
    }
}
