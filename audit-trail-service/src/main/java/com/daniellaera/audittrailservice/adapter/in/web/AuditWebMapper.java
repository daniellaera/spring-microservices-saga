package com.daniellaera.audittrailservice.adapter.in.web;

import com.daniellaera.audittrailservice.adapter.in.web.dto.AuditEventDTO;
import com.daniellaera.audittrailservice.adapter.in.web.dto.SagaStatsDTO;
import com.daniellaera.audittrailservice.domain.model.AuditEvent;
import com.daniellaera.audittrailservice.domain.model.PageResult;
import com.daniellaera.audittrailservice.domain.model.SagaFlow;
import com.daniellaera.audittrailservice.domain.model.SagaStats;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

import java.time.ZoneOffset;
import java.util.List;

final class AuditWebMapper {

    // The page JSON has always been Spring Data's, sorted: the store sorts newest first, ties by id
    private static final Sort NEWEST_FIRST = Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));

    private AuditWebMapper() {
    }

    static Page<AuditEventDTO> toPage(PageResult<AuditEvent> result) {
        return new PageImpl<>(toDtos(result.content()),
                PageRequest.of(result.page().page(), result.page().size(), NEWEST_FIRST), result.totalElements());
    }

    static List<AuditEventDTO> toDtos(List<AuditEvent> events) {
        return events.stream().map(AuditWebMapper::toDto).toList();
    }

    // createdAt is UTC: recordedAt is the same instant with its offset
    static AuditEventDTO toDto(AuditEvent e) {
        return new AuditEventDTO(
                e.id(),
                e.eventType().name(),
                e.userEmail(),
                e.entityType(),
                e.entityId(),
                e.payload(),
                e.serviceName(),
                e.createdAt(),
                e.correlationId(),
                e.createdAt() != null ? e.createdAt().toInstant(ZoneOffset.UTC) : null
        );
    }

    static SagaStatsDTO toDto(SagaStats stats) {
        SagaFlow flow = stats.flow();
        return new SagaStatsDTO(stats.period().from(), stats.period().to(),
                new SagaStatsDTO.Steps(flow.placed(), flow.stockReserved(), flow.paid(), flow.confirmed()),
                new SagaStatsDTO.Branches(flow.stockRejected(), flow.paymentFailed(), flow.stockReleased(),
                        flow.refunded(), flow.cancelled()),
                flow.inProgress(),
                new SagaStatsDTO.Duration(flow.finished(), flow.medianSeconds(), flow.p95Seconds()),
                new SagaStatsDTO.StockData(flow.withoutStockData(), flow.completeFrom()),
                new SagaStatsDTO.Incidents(stats.incidents().count(), stats.incidents().latest().stream()
                        .map(i -> new SagaStatsDTO.Incident(i.eventId(), i.eventType().name(), i.orderId(), i.recordedAt()))
                        .toList()));
    }
}
