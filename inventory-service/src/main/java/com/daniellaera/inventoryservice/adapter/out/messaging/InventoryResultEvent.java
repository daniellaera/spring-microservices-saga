package com.daniellaera.inventoryservice.adapter.out.messaging;

import com.fasterxml.jackson.annotation.JsonInclude;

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
        // why the order was REJECTED (RejectionReason); left out when there is none
        @JsonInclude(JsonInclude.Include.NON_NULL)
        String reason
) {}
