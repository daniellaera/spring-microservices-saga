package com.daniellaera.orderservice.domain.model;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

/**
 * The period [from, to) the figures cover, read in the viewer's time zone. It never reaches past now: a period that
 * ends tonight stops at the current instant, so that the comparison below is fair.
 */
public record StatsPeriod(Instant from, Instant to, ZoneId zone) {

    public enum Bucket { HOUR, DAY }

    static final Duration MAX_LENGTH = Duration.ofDays(400);

    public static StatsPeriod upToNow(Instant from, Instant to, ZoneId zone, Instant now) {
        if (!from.isBefore(to)) {
            throw new InvalidPeriodException("The period must start before it ends");
        }
        if (Duration.between(from, to).compareTo(MAX_LENGTH) > 0) {
            throw new InvalidPeriodException("The period must not be longer than " + MAX_LENGTH.toDays() + " days");
        }
        if (!from.isBefore(now)) {
            throw new InvalidPeriodException("The period must start in the past");
        }
        return new StatsPeriod(from, to.isAfter(now) ? now : to, zone);
    }

    /**
     * The same wall-clock period, moved back by the number of calendar days this one touches: the 30 days before a
     * 30-day period, yesterday up to the same time for a day that is not over yet. Moving calendar days rather than
     * hours keeps midnight at midnight across a daylight-saving change.
     */
    public StatsPeriod previous() {
        long days = ChronoUnit.DAYS.between(firstDay(), lastDay()) + 1;
        return new StatsPeriod(
                from.atZone(zone).minusDays(days).toInstant(),
                to.atZone(zone).minusDays(days).toInstant(),
                zone);
    }

    public Bucket bucket() {
        return firstDay().equals(lastDay()) ? Bucket.HOUR : Bucket.DAY;
    }

    /**
     * Where each bucket of the series starts, in order; a bucket ends where the next one starts, the last one at the
     * end of the period. Days are the zone's own, so one can last 23 or 25 hours; hours are real hours, so such a day
     * has 23 or 25 of them.
     */
    public List<Instant> bucketStarts() {
        List<Instant> starts = new ArrayList<>();
        starts.add(from);
        if (bucket() == Bucket.HOUR) {
            for (Instant hour = from.plus(1, ChronoUnit.HOURS); hour.isBefore(to); hour = hour.plus(1, ChronoUnit.HOURS)) {
                starts.add(hour);
            }
        } else {
            for (LocalDate day = firstDay().plusDays(1); !day.isAfter(lastDay()); day = day.plusDays(1)) {
                starts.add(day.atStartOfDay(zone).toInstant());
            }
        }
        return starts;
    }

    private LocalDate firstDay() {
        return LocalDate.ofInstant(from, zone);
    }

    // the end is exclusive: a period that ends at midnight does not touch the day that starts there
    private LocalDate lastDay() {
        return LocalDate.ofInstant(to.minusNanos(1), zone);
    }
}
