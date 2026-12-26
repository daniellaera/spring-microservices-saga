package com.daniellaera.audittrailservice.adapter.in.web.dto;

import java.time.Instant;
import java.util.List;

/**
 * GET /audit/stats. Every number of steps and branches counts distinct orders placed in [from, to), whenever they got
 * that far. Durations run from order placed to its final status and are null without a finished order.
 */
public record SagaStatsDTO(Instant from, Instant to, Steps steps, Branches branches, long inProgress,
                           Duration duration, StockData stockData, Incidents incidents) {

    public record Steps(long placed, long stockReserved, long paid, long confirmed) {}

    public record Branches(long stockRejected, long paymentFailed, long stockReleased, long refunded, long cancelled) {}

    public record Duration(long orders, Double medianSeconds, Double p95Seconds) {}

    /**
     * Before events had a correlation id, a reservation named no order. For missing of the period's orders it is not
     * known whether their stock was reserved, so a failure counts in neither branch. The data is complete from the
     * order placed at completeFrom on (null when no order of the period has it).
     */
    public record StockData(long missing, Instant completeFrom) {}

    /** Recorded in the period and not resolved by anything automatic: all counted, the latest listed. */
    public record Incidents(long count, List<Incident> latest) {}

    public record Incident(long eventId, String eventType, String orderId, Instant recordedAt) {}
}
