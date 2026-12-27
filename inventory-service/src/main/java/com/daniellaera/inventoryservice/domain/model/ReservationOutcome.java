package com.daniellaera.inventoryservice.domain.model;

/** The decision on an order; a rejection has its reason, an approval has none. */
public record ReservationOutcome(ReservationDecision decision, RejectionReason reason) {

    public static ReservationOutcome approved() {
        return new ReservationOutcome(ReservationDecision.APPROVED, null);
    }

    public static ReservationOutcome rejected(RejectionReason reason) {
        return new ReservationOutcome(ReservationDecision.REJECTED, reason);
    }
}
