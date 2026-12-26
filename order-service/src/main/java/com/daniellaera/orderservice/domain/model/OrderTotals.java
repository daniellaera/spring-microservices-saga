package com.daniellaera.orderservice.domain.model;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * The orders placed in a period, by their status today. Revenue is the total of the CONFIRMED ones.
 *
 * @param confirmedWithoutAmount CONFIRMED orders from before amounts were stored (total_amount is NULL): they count as
 *                               orders and add nothing to the revenue
 */
public record OrderTotals(long placed, long confirmed, long cancelled, long pending, BigDecimal revenue,
                          long confirmedWithoutAmount) {

    // enough for a reader to round once: a change between two figures rounded here would be rounded twice
    private static final int DIGITS = 10;

    /** CONFIRMED / (CONFIRMED + CANCELLED), from 0 to 1; null while no order has a final status. */
    public BigDecimal confirmationRate() {
        long finished = confirmed + cancelled;
        return finished == 0 ? null
                : BigDecimal.valueOf(confirmed).divide(BigDecimal.valueOf(finished), DIGITS, RoundingMode.HALF_UP);
    }

    /** Revenue / CONFIRMED orders; null without a CONFIRMED order. */
    public BigDecimal averageOrderValue() {
        return confirmed == 0 ? null : revenue.divide(BigDecimal.valueOf(confirmed), DIGITS, RoundingMode.HALF_UP);
    }
}
