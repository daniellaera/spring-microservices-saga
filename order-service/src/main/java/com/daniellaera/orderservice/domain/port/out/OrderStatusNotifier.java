package com.daniellaera.orderservice.domain.port.out;

import com.daniellaera.orderservice.domain.model.Order;

/** Tells the connected browsers about an order. Best effort: it never fails its caller, nor waits for a client. */
public interface OrderStatusNotifier {

    /** Called in the transaction that places the order: nothing is sent unless, and until, that transaction commits. */
    void orderPlaced(Order order);

    void statusChanged(Order order);
}
