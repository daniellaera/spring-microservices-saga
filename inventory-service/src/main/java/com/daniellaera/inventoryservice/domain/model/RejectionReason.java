package com.daniellaera.inventoryservice.domain.model;

/**
 * Why an order was rejected. The names are part of the event contract: they travel as {@code reason} through
 * inventory-topic and payment-topic to the saga timeline and the customer (ADR 21). Add names, never rename one.
 */
public enum RejectionReason {
    INSUFFICIENT_STOCK,
    UNKNOWN_PRODUCT,
    /** Another stock change kept a product locked for too long. */
    PRODUCT_BUSY,
    /** A line's price is not the shop's: it was changed since the page was loaded, or tampered with. */
    PRICE_MISMATCH,
    /** The order carries no price or total to check, or the shop has no price for the product. */
    PRICE_MISSING,
    /** A quantity below 1, or none. */
    INVALID_QUANTITY,
    /** A line's total is not price × quantity, or the order's total is not the sum of its lines. */
    TOTAL_MISMATCH,
    /** The same product on two lines. */
    DUPLICATE_PRODUCT
}
