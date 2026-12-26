package com.daniellaera.audittrailservice.domain.model;

import java.time.Instant;
import java.util.EnumSet;
import java.util.Set;

/** An event that needs a person. orderId is null when the event could not say which order it was about. */
public record SagaIncident(long eventId, AuditEventType eventType, String orderId, Instant recordedAt) {

    /** Dead letters, refunds Stripe refused, and events the outbox gave up on: nothing retries any of them. */
    public static final Set<AuditEventType> TYPES = EnumSet.of(
            AuditEventType.ORDER_DEAD_LETTERED,
            AuditEventType.PAYMENT_DEAD_LETTERED,
            AuditEventType.STOCK_RESERVATION_DEAD_LETTERED,
            AuditEventType.STOCK_RESTORE_DEAD_LETTERED,
            AuditEventType.PAYMENT_REFUND_FAILED,
            AuditEventType.OUTBOX_EVENT_FAILED);
}
