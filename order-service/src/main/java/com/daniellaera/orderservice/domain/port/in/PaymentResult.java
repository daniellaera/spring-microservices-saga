package com.daniellaera.orderservice.domain.port.in;

import java.math.BigDecimal;

/**
 * Outcome of a payment as received on payment-topic. Components mirror the inbound PaymentEvent exactly,
 * because this record is also what the ORDER_CONFIRMED / ORDER_CANCELLED audit events tell. The reason says why
 * inventory rejected the order; it is null for any other result.
 */
public record PaymentResult(Long orderId, String productName, Integer quantity, String status,
                            BigDecimal price, BigDecimal totalAmount, String userEmail, String reason) {

    /** A result without a reason. */
    public PaymentResult(Long orderId, String productName, Integer quantity, String status, BigDecimal price,
                         BigDecimal totalAmount, String userEmail) {
        this(orderId, productName, quantity, status, price, totalAmount, userEmail, null);
    }

    public boolean succeeded() {
        return "SUCCESS".equals(status);
    }
}
