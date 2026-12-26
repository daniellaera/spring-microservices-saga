package com.daniellaera.orderservice.domain.model;

import java.util.List;

/** Orders still PENDING long after the saga should have ended: how many, and the oldest of them. */
public record StuckOrders(long count, List<Order> oldest) {
}
