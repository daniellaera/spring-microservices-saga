package com.daniellaera.paymentservice.adapter.out.messaging;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.math.BigDecimal;
import java.util.List;

/** reason: why inventory rejected the order, on a FAILED payment only; left out when there is none. */
public record PaymentEvent(Long orderId, String productName, Integer quantity, String status, BigDecimal price,
                           BigDecimal totalAmount, String userEmail, List<OrderItemEvent> items,
                           @JsonInclude(JsonInclude.Include.NON_NULL) String reason) {

    /** An event without a reason. */
    public PaymentEvent(Long orderId, String productName, Integer quantity, String status, BigDecimal price,
                        BigDecimal totalAmount, String userEmail, List<OrderItemEvent> items) {
        this(orderId, productName, quantity, status, price, totalAmount, userEmail, items, null);
    }
}
