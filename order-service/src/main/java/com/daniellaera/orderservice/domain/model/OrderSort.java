package com.daniellaera.orderservice.domain.model;

/** The orders the all-orders list can be sorted in. Ties, and orders without a total, are resolved by the adapter. */
public enum OrderSort {
    NEWEST_FIRST, OLDEST_FIRST, HIGHEST_TOTAL, LOWEST_TOTAL
}
