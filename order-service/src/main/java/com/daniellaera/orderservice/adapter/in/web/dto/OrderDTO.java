package com.daniellaera.orderservice.adapter.in.web.dto;

import com.daniellaera.orderservice.domain.model.OrderStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

/**
 * createdAt is the time the order was placed in UTC without an offset, as it has always been sent; placedAt is the
 * same instant with its offset (ISO-8601, Z), for clients that show it in their own time zone.
 */
public record OrderDTO(Long id, String productName, Integer quantity, BigDecimal price, BigDecimal totalAmount, OrderStatus status, String userEmail, LocalDateTime createdAt, String paymentIntentId, List<OrderItemDTO> items, Instant placedAt) {}
