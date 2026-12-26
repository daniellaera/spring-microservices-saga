package com.daniellaera.orderservice.adapter.out.notification;

import com.daniellaera.orderservice.domain.model.Order;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneOffset;

/** What the admin stream says about an order that was placed, or whose status changed. */
public record AdminOrderUpdate(Long orderId, String status, String userEmail, BigDecimal totalAmount, Instant placedAt) {

    static AdminOrderUpdate of(Order order) {
        return new AdminOrderUpdate(order.id(), order.status().name(), order.userEmail(), order.totalAmount(),
                order.createdAt() != null ? order.createdAt().toInstant(ZoneOffset.UTC) : null);
    }
}
