package com.daniellaera.audittrailservice.application;

import com.daniellaera.audittrailservice.domain.model.AuditEventType;
import com.daniellaera.audittrailservice.domain.model.InvalidPeriodException;
import com.daniellaera.audittrailservice.domain.model.SagaFlow;
import com.daniellaera.audittrailservice.domain.model.SagaIncident;
import com.daniellaera.audittrailservice.domain.model.SagaIncidents;
import com.daniellaera.audittrailservice.domain.model.SagaStats;
import com.daniellaera.audittrailservice.domain.model.StatsPeriod;
import com.daniellaera.audittrailservice.domain.port.out.SagaStatsRepository;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SagaStatsServiceTest {

    private static final Instant FROM = Instant.parse("2026-11-01T00:00:00Z");
    private static final SagaFlow FLOW = new SagaFlow(1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 2.0, 2.0, 0, FROM);

    @Test
    void stats_areTheFlowAndTheIncidentsOfThePeriod() {
        StatsPeriod period = new StatsPeriod(FROM, FROM.plusSeconds(60));
        SagaIncidents incidents = new SagaIncidents(1, List.of(
                new SagaIncident(1, AuditEventType.PAYMENT_REFUND_FAILED, "42", FROM)));

        SagaStats stats = new SagaStatsService(new SagaStatsRepository() {
            @Override
            public SagaFlow flowOf(StatsPeriod ordersPlacedIn) {
                assertThat(ordersPlacedIn).isEqualTo(period);
                return FLOW;
            }

            @Override
            public SagaIncidents incidentsIn(StatsPeriod recordedIn, int limit) {
                assertThat(recordedIn).isEqualTo(period);
                assertThat(limit).isEqualTo(20);
                return incidents;
            }
        }).statsOf(period);

        assertThat(stats).isEqualTo(new SagaStats(period, FLOW, incidents));
    }

    @Test
    void aPeriod_startsBeforeItEnds_andLastsAtMost400Days() {
        assertThatThrownBy(() -> new StatsPeriod(FROM, FROM)).isInstanceOf(InvalidPeriodException.class);
        assertThatThrownBy(() -> new StatsPeriod(FROM, FROM.plus(Duration.ofDays(401))))
                .isInstanceOf(InvalidPeriodException.class);
    }

    // A new kind of failure must not stay out of "needs attention" unnoticed
    @Test
    void everyEventThatNothingRetries_isAnIncident() {
        assertThat(SagaIncident.TYPES).containsExactlyInAnyOrderElementsOf(Arrays.stream(AuditEventType.values())
                .filter(type -> type.name().endsWith("_DEAD_LETTERED") || type.name().endsWith("REFUND_FAILED")
                        || type.name().startsWith("OUTBOX_"))
                .toList());
    }
}
