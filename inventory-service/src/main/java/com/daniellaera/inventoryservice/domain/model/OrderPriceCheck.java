package com.daniellaera.inventoryservice.domain.model;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Prices and totals of an order come from the browser. This is the only place that compares them with the shop's own
 * (ADR 21): payment-service then only has to check that the customer paid the order's total. Amounts are compared by
 * value, so 20 equals 20.00, and nothing is rounded: 999.994 is not 999.99.
 */
public final class OrderPriceCheck {

    private OrderPriceCheck() {
    }

    /**
     * Empty when the order asks for exactly what its products cost.
     *
     * @param productsByName the product of every line
     */
    public static Optional<RejectionReason> check(List<OrderLine> lines, BigDecimal orderTotal,
                                                  Map<String, Product> productsByName) {
        Set<String> seen = new HashSet<>();
        BigDecimal sum = BigDecimal.ZERO;
        for (OrderLine line : lines) {
            if (!seen.add(line.productName())) {
                return Optional.of(RejectionReason.DUPLICATE_PRODUCT);
            }
            Optional<RejectionReason> problem = check(line, productsByName.get(line.productName()).price());
            if (problem.isPresent()) {
                return problem;
            }
            sum = sum.add(line.totalAmount());
        }
        if (orderTotal == null) {
            return Optional.of(RejectionReason.PRICE_MISSING);
        }
        return differs(orderTotal, sum) ? Optional.of(RejectionReason.TOTAL_MISMATCH) : Optional.empty();
    }

    private static Optional<RejectionReason> check(OrderLine line, BigDecimal shopPrice) {
        if (line.quantity() == null || line.quantity() < 1) {
            return Optional.of(RejectionReason.INVALID_QUANTITY);
        }
        // a product that was never given a price (0.00 by default) is not for sale, rather than free
        if (line.price() == null || line.totalAmount() == null || shopPrice == null || shopPrice.signum() <= 0) {
            return Optional.of(RejectionReason.PRICE_MISSING);
        }
        if (differs(line.price(), shopPrice)) {
            return Optional.of(RejectionReason.PRICE_MISMATCH);
        }
        if (differs(line.totalAmount(), shopPrice.multiply(BigDecimal.valueOf(line.quantity())))) {
            return Optional.of(RejectionReason.TOTAL_MISMATCH);
        }
        return Optional.empty();
    }

    private static boolean differs(BigDecimal one, BigDecimal other) {
        return one.compareTo(other) != 0;
    }
}
