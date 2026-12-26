package com.daniellaera.audittrailservice.domain.model;

import java.time.Duration;
import java.time.Instant;

/** [from, to), at most 400 days. */
public record StatsPeriod(Instant from, Instant to) {

    static final Duration MAX_LENGTH = Duration.ofDays(400);

    public StatsPeriod {
        if (!from.isBefore(to)) {
            throw new InvalidPeriodException("The period must start before it ends");
        }
        if (Duration.between(from, to).compareTo(MAX_LENGTH) > 0) {
            throw new InvalidPeriodException("The period must not be longer than " + MAX_LENGTH.toDays() + " days");
        }
    }
}
