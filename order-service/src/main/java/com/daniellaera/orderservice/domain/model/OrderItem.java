package com.daniellaera.orderservice.domain.model;

import java.math.BigDecimal;

public record OrderItem(Long id, String productName, int quantity, BigDecimal price, BigDecimal totalAmount) {

    /** A line of a new order. The price is the customer's word: inventory-service compares it with the shop's (ADR 21). */
    public static OrderItem of(String productName, int quantity, BigDecimal price) {
        if (quantity < 1) {
            throw new InvalidOrderItemException("Quantity must be at least 1");
        }
        if (price == null || price.signum() <= 0) {
            throw new InvalidOrderItemException("Price must be greater than 0");
        }
        return new OrderItem(null, productName, quantity, price, price.multiply(BigDecimal.valueOf(quantity)));
    }
}
