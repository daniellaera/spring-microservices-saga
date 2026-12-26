package com.daniellaera.orderservice.domain.model;

import java.math.BigDecimal;
import java.time.Instant;

/** One day or hour of the series, zeros included: the orders placed in it, by their status today. */
public record OrderBucket(Instant start, BigDecimal revenue, long confirmed, long cancelled, long pending) {
}
