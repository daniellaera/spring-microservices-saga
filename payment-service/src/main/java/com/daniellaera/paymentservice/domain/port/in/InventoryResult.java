package com.daniellaera.paymentservice.domain.port.in;

import java.math.BigDecimal;
import java.util.List;

/**
 * Inventory's verdict on an order, as received on inventory-topic. Mirrors the event, items included: they are
 * passed through untouched to the payment result. So is the reason of a rejection, null when there is none.
 */
public record InventoryResult(Long orderId, String status, String productName, Integer quantity, BigDecimal price,
                              BigDecimal totalAmount, String userEmail, String paymentIntentId, List<Item> items,
                              String reason) {

    public record Item(String productName, Integer quantity, BigDecimal price, BigDecimal totalAmount) {}

    /** A result without a reason. */
    public InventoryResult(Long orderId, String status, String productName, Integer quantity, BigDecimal price,
                           BigDecimal totalAmount, String userEmail, String paymentIntentId, List<Item> items) {
        this(orderId, status, productName, quantity, price, totalAmount, userEmail, paymentIntentId, items, null);
    }

    public boolean approved() {
        return "APPROVED".equals(status);
    }

    public boolean hasPaymentIntent() {
        return paymentIntentId != null && !paymentIntentId.isBlank();
    }
}
