package com.daniellaera.orderservice.domain.model;

import java.util.List;

/** The orders of an export, and whether more matched than an export may hold. */
public record OrderExport(List<Order> orders, boolean truncated) {
}
