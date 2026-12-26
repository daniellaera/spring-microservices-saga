package com.daniellaera.orderservice.domain.model;

import java.math.BigDecimal;

/** What the CONFIRMED orders of a period sold of one product. */
public record ProductSales(String productName, long units, BigDecimal revenue) {
}
