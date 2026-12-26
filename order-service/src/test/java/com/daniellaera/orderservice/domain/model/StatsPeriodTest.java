package com.daniellaera.orderservice.domain.model;

import com.daniellaera.orderservice.domain.model.StatsPeriod.Bucket;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class StatsPeriodTest {

    private static final ZoneId ZURICH = ZoneId.of("Europe/Zurich");
    private static final Instant LATER = Instant.parse("2027-01-01T00:00:00Z");

    @Test
    void aPeriodThatIsNotOver_endsNow_andIsComparedWithTheSamePartOfThePreviousOne() {
        // "today" at 14:30 in Zurich (UTC+2)
        StatsPeriod today = StatsPeriod.upToNow(at("2026-06-09T22:00:00Z"), at("2026-06-10T22:00:00Z"), ZURICH,
                at("2026-06-10T12:30:00Z"));

        assertThat(today.to()).isEqualTo("2026-06-10T12:30:00Z");
        assertThat(today.previous().from()).isEqualTo("2026-06-08T22:00:00Z");
        assertThat(today.previous().to()).isEqualTo("2026-06-09T12:30:00Z");
        assertThat(today.bucket()).isEqualTo(Bucket.HOUR);
        // 00:00 to 14:00, the hour that is running included
        assertThat(today.bucketStarts()).hasSize(15).endsWith(at("2026-06-10T12:00:00Z"));
    }

    @Test
    void wholeDays_areComparedWithAsManyDaysBefore_withoutAGapOrAnOverlap() {
        StatsPeriod week = period("2026-06-02T22:00:00Z", "2026-06-09T22:00:00Z");

        assertThat(week.bucketStarts()).hasSize(7);
        assertThat(week.previous().from()).isEqualTo("2026-05-26T22:00:00Z");
        assertThat(week.previous().to()).isEqualTo(week.from());
    }

    @Test
    void theDayWithoutTwoOClock_lasts23Hours() {
        // Zurich, 28 to 30 March 2026: summer time starts on the 29th
        StatsPeriod period = period("2026-03-27T23:00:00Z", "2026-03-30T22:00:00Z");

        assertThat(period.bucketStarts()).containsExactly(
                at("2026-03-27T23:00:00Z"), at("2026-03-28T23:00:00Z"), at("2026-03-29T22:00:00Z"));
        // midnight to midnight, though the three days before last an hour more
        assertThat(period.previous().from()).isEqualTo("2026-03-24T23:00:00Z");
        assertThat(period.previous().to()).isEqualTo("2026-03-27T23:00:00Z");
        assertThat(period("2026-03-28T23:00:00Z", "2026-03-29T22:00:00Z").bucketStarts()).hasSize(23);
    }

    @Test
    void theDayWithTwoOClockTwice_lasts25Hours() {
        StatsPeriod day = period("2026-10-24T22:00:00Z", "2026-10-25T23:00:00Z");

        assertThat(day.bucket()).isEqualTo(Bucket.HOUR);
        List<Instant> hours = day.bucketStarts();
        assertThat(hours).hasSize(25).doesNotHaveDuplicates();
        assertThat(Duration.between(hours.getFirst(), hours.getLast())).isEqualTo(Duration.ofHours(24));
    }

    @Test
    void aPeriodThatMakesNoSense_isRefused() {
        Instant now = at("2026-06-10T12:00:00Z");
        assertThatThrownBy(() -> StatsPeriod.upToNow(now, now, ZURICH, LATER))
                .isInstanceOf(InvalidPeriodException.class).hasMessageContaining("start before it ends");
        assertThatThrownBy(() -> StatsPeriod.upToNow(now, now.plusSeconds(1), ZURICH, now))
                .isInstanceOf(InvalidPeriodException.class).hasMessageContaining("in the past");
        assertThatThrownBy(() -> StatsPeriod.upToNow(now.minus(Duration.ofDays(401)), now, ZURICH, LATER))
                .isInstanceOf(InvalidPeriodException.class).hasMessageContaining("400 days");
    }

    private static StatsPeriod period(String from, String to) {
        return StatsPeriod.upToNow(at(from), at(to), ZURICH, LATER);
    }

    private static Instant at(String instant) {
        return Instant.parse(instant);
    }
}
