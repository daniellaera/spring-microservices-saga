package com.daniellaera.orderservice.adapter.out.persistence;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

/** orders.created_at has no offset and holds UTC: the services' containers have always run in UTC. */
final class UtcTimestamps {

    private UtcTimestamps() {
    }

    static LocalDateTime toColumn(Instant instant) {
        return LocalDateTime.ofInstant(instant, ZoneOffset.UTC);
    }

    static Instant fromColumn(LocalDateTime column) {
        return column.toInstant(ZoneOffset.UTC);
    }
}
