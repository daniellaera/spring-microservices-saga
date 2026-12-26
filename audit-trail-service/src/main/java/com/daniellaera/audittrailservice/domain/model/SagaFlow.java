package com.daniellaera.audittrailservice.domain.model;

import java.time.Instant;

/**
 * How far the sagas of the orders placed in a period came, whenever they got there: every number counts distinct
 * orders, never events. An order's stock was reserved when an event says so, or when it was paid or its stock released.
 * Of an order from before the correlation id that may not be known: its failure then counts in neither stockRejected
 * nor paymentFailed.
 *
 * @param stockRejected   the payment result was a failure and no stock had been reserved: inventory said no
 * @param paymentFailed   the payment result was a failure after the reservation
 * @param stockReleased   the reservation was given back
 * @param refunded        the captured payment was given back, after a rejection or a failed payment
 * @param inProgress      neither confirmed nor cancelled so far
 * @param finished        the orders behind the two durations: placed to confirmed or cancelled, whichever came first
 * @param medianSeconds   null without a finished order, like p95Seconds
 * @param withoutStockData orders from before the correlation id of which it is not known whether their stock was reserved
 * @param completeFrom    when the first order with complete data was placed; null without one
 */
public record SagaFlow(long placed, long stockReserved, long paid, long confirmed,
                       long stockRejected, long paymentFailed, long stockReleased, long refunded, long cancelled,
                       long inProgress, long finished, Double medianSeconds, Double p95Seconds,
                       long withoutStockData, Instant completeFrom) {
}
