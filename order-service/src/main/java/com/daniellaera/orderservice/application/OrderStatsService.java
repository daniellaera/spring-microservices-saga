package com.daniellaera.orderservice.application;

import com.daniellaera.orderservice.domain.model.OrderStats;
import com.daniellaera.orderservice.domain.model.StatsPeriod;
import com.daniellaera.orderservice.domain.port.in.OrderStatsQuery;
import com.daniellaera.orderservice.domain.port.out.OrderStatsRepository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;

public class OrderStatsService implements OrderStatsQuery {

    /** The saga ends in seconds, its Stripe retries within about 80 s: an order PENDING for longer needs a person. */
    public static final Duration STUCK_AFTER = Duration.ofMinutes(5);
    static final int TOP_PRODUCTS = 5;
    static final int LISTED_STUCK_ORDERS = 10;

    private final OrderStatsRepository repository;
    private final Clock clock;

    public OrderStatsService(OrderStatsRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    // One snapshot for all the queries: an order confirmed in between would make the series disagree with the totals
    @Override
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public OrderStats statsOf(Instant from, Instant to, ZoneId zone) {
        Instant now = clock.instant();
        StatsPeriod period = StatsPeriod.upToNow(from, to, zone, now);
        StatsPeriod previous = period.previous();
        return new OrderStats(
                period, repository.totals(period.from(), period.to()),
                previous, repository.totals(previous.from(), previous.to()),
                repository.series(period.bucketStarts(), period.to()),
                repository.topProducts(period.from(), period.to(), TOP_PRODUCTS),
                repository.pendingSince(now.minus(STUCK_AFTER), LISTED_STUCK_ORDERS));
    }
}
