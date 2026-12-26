package com.daniellaera.orderservice.domain.model;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

class OrderTotalsTest {

    @Test
    void rateAndAverage_countOnlyWhatTheyAreAbout() {
        // 10 placed: 5 confirmed, 1 cancelled, 4 pending. 5 / 6 = 0.8333, 100 / 5 = 20
        OrderTotals totals = new OrderTotals(10, 5, 1, 4, new BigDecimal("100.00"), 0);

        assertThat(totals.confirmationRate()).isEqualTo("0.8333333333");
        assertThat(totals.averageOrderValue()).isEqualTo("20.0000000000");
    }

    @Test
    void withNothingToDivideBy_thereIsNoFigure() {
        OrderTotals onlyPending = new OrderTotals(3, 0, 0, 3, BigDecimal.ZERO, 0);
        assertThat(onlyPending.confirmationRate()).isNull();
        assertThat(onlyPending.averageOrderValue()).isNull();

        // every order cancelled: a rate of zero, which is a figure
        OrderTotals onlyCancelled = new OrderTotals(2, 0, 2, 0, BigDecimal.ZERO, 0);
        assertThat(onlyCancelled.confirmationRate()).isEqualByComparingTo("0");
        assertThat(onlyCancelled.averageOrderValue()).isNull();
    }
}
