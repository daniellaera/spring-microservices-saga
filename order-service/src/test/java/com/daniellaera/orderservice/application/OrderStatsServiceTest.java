package com.daniellaera.orderservice.application;

import com.daniellaera.orderservice.domain.model.InvalidPeriodException;
import com.daniellaera.orderservice.domain.model.OrderBucket;
import com.daniellaera.orderservice.domain.model.OrderStats;
import com.daniellaera.orderservice.domain.model.OrderTotals;
import com.daniellaera.orderservice.domain.model.ProductSales;
import com.daniellaera.orderservice.domain.model.StuckOrders;
import com.daniellaera.orderservice.domain.port.out.OrderStatsRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OrderStatsServiceTest {

    private static final Instant NOW = Instant.parse("2026-06-10T12:30:00Z");
    private static final ZoneId UTC = ZoneId.of("UTC");

    private final RecordingStats repository = new RecordingStats();
    private final OrderStatsService service = new OrderStatsService(repository, Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void today_isReadUpToNow_andYesterdayUpToTheSameTime() {
        OrderStats stats = service.statsOf(Instant.parse("2026-06-10T00:00:00Z"), Instant.parse("2026-06-11T00:00:00Z"), UTC);

        assertThat(repository.totalsAsked).containsExactly(
                "2026-06-10T00:00:00Z/2026-06-10T12:30:00Z", "2026-06-09T00:00:00Z/2026-06-09T12:30:00Z");
        assertThat(stats.totals().placed()).isEqualTo(1);
        assertThat(stats.previousTotals().placed()).isEqualTo(2);
        assertThat(repository.seriesStarts).hasSize(13);
        assertThat(repository.seriesEnd).isEqualTo(NOW);
        assertThat(repository.topAsked).isEqualTo("2026-06-10T00:00:00Z/2026-06-10T12:30:00Z/5");
    }

    @Test
    void stuckOrders_arePendingForFiveMinutes_whateverThePeriod() {
        service.statsOf(Instant.parse("2026-01-01T00:00:00Z"), Instant.parse("2026-01-02T00:00:00Z"), UTC);

        assertThat(repository.pendingBefore).isEqualTo("2026-06-10T12:25:00Z");
    }

    @Test
    void anInvalidPeriod_asksTheDatabaseNothing() {
        assertThatThrownBy(() -> service.statsOf(NOW, NOW, UTC)).isInstanceOf(InvalidPeriodException.class);

        assertThat(repository.totalsAsked).isEmpty();
    }

    private static class RecordingStats implements OrderStatsRepository {
        private final List<String> totalsAsked = new ArrayList<>();
        private List<Instant> seriesStarts;
        private Instant seriesEnd;
        private String topAsked;
        private Instant pendingBefore;

        @Override
        public OrderTotals totals(Instant from, Instant to) {
            totalsAsked.add(from + "/" + to);
            return new OrderTotals(totalsAsked.size(), 0, 0, totalsAsked.size(), BigDecimal.ZERO, 0);
        }

        @Override
        public List<OrderBucket> series(List<Instant> bucketStarts, Instant to) {
            seriesStarts = bucketStarts;
            seriesEnd = to;
            return List.of();
        }

        @Override
        public List<ProductSales> topProducts(Instant from, Instant to, int limit) {
            topAsked = from + "/" + to + "/" + limit;
            return List.of();
        }

        @Override
        public StuckOrders pendingSince(Instant placedBefore, int limit) {
            pendingBefore = placedBefore;
            return new StuckOrders(0, List.of());
        }
    }
}
