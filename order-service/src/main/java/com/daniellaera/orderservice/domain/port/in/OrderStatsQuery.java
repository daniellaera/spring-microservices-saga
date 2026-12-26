package com.daniellaera.orderservice.domain.port.in;

import com.daniellaera.orderservice.domain.model.OrderStats;

import java.time.Instant;
import java.time.ZoneId;

public interface OrderStatsQuery {

    /** The figures of the orders placed in [from, to), with the days of the given zone. */
    OrderStats statsOf(Instant from, Instant to, ZoneId zone);
}
