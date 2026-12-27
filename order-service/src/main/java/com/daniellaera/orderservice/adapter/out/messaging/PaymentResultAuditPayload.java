package com.daniellaera.orderservice.adapter.out.messaging;

import com.daniellaera.orderservice.domain.port.in.PaymentResult;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.math.BigDecimal;

/** ORDER_CONFIRMED / ORDER_CANCELLED audit payload: the payment result, with the reason only when there is one. */
record PaymentResultAuditPayload(Long orderId, String productName, Integer quantity, String status, BigDecimal price,
                                 BigDecimal totalAmount, String userEmail,
                                 @JsonInclude(JsonInclude.Include.NON_NULL) String reason) {

    static PaymentResultAuditPayload of(PaymentResult result) {
        return new PaymentResultAuditPayload(result.orderId(), result.productName(), result.quantity(), result.status(),
                result.price(), result.totalAmount(), result.userEmail(), result.reason());
    }
}
