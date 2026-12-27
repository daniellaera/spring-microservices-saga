package com.daniellaera.inventoryservice.domain.port.out;

import com.daniellaera.inventoryservice.domain.model.RejectionReason;
import com.daniellaera.inventoryservice.domain.model.ReservationDecision;
import com.daniellaera.inventoryservice.domain.port.in.ReserveStockCommand;

public interface InventoryResultPublisher {
    /** Never throws: a failed publish is logged and swallowed. The reason is null unless the order is rejected. */
    void publish(ReserveStockCommand command, ReservationDecision decision, RejectionReason reason);

    /** A result without a reason. */
    default void publish(ReserveStockCommand command, ReservationDecision decision) {
        publish(command, decision, null);
    }
}
