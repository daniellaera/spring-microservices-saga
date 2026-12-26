package com.daniellaera.audittrailservice.adapter.in.web;

import com.daniellaera.audittrailservice.adapter.in.web.dto.AuditEventDTO;
import com.daniellaera.audittrailservice.adapter.in.web.dto.SagaStatsDTO;
import com.daniellaera.audittrailservice.domain.model.AuditEventFilter;
import com.daniellaera.audittrailservice.domain.model.AuditEventType;
import com.daniellaera.audittrailservice.domain.model.InvalidPeriodException;
import com.daniellaera.audittrailservice.domain.model.PageQuery;
import com.daniellaera.audittrailservice.domain.model.StatsPeriod;
import com.daniellaera.audittrailservice.domain.port.in.AuditEventQuery;
import com.daniellaera.audittrailservice.domain.port.in.SagaStatsQuery;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;

// Named path variables: the build does not compile with -parameters
@RestController
@RequestMapping("/audit")
@RequiredArgsConstructor
@Slf4j
public class AuditController {

    private final AuditEventQuery auditEventQuery;
    private final SagaStatsQuery sagaStatsQuery;

    private static final int MAX_PAGE_SIZE = 200;

    // Every filter is optional, so a plain GET /audit?page=&size= answers as it always has. An unknown event type or
    // an unreadable instant is a 400.
    @GetMapping
    public ResponseEntity<Page<AuditEventDTO>> getAll(
            @RequestParam(name = "page", defaultValue = "0") int page,
            @RequestParam(name = "size", defaultValue = "50") int size,
            @RequestParam(name = "q", required = false) String q,
            @RequestParam(name = "eventType", required = false) List<AuditEventType> eventTypes,
            @RequestParam(name = "serviceName", required = false) String serviceName,
            @RequestParam(name = "userEmail", required = false) String userEmail,
            @RequestParam(name = "orderId", required = false) String orderId,
            @RequestParam(name = "from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(name = "to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
        AuditEventFilter filter = new AuditEventFilter(q, eventTypes, serviceName, userEmail, orderId, from, to);
        return ResponseEntity.ok(AuditWebMapper.toPage(auditEventQuery.search(filter,
                new PageQuery(Math.max(page, 0), Math.clamp(size, 1, MAX_PAGE_SIZE)))));
    }

    // The saga of the orders placed in [from, to) in figures, and the incidents recorded in it
    @GetMapping("/stats")
    public ResponseEntity<SagaStatsDTO> getStats(
            @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
        try {
            return ResponseEntity.ok(AuditWebMapper.toDto(sagaStatsQuery.statsOf(new StatsPeriod(from, to))));
        } catch (InvalidPeriodException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }

    // One order's saga, oldest first: ORDER_CREATED, STOCK_DEDUCTED, PAYMENT_*, ORDER_* or the compensation
    @GetMapping("/orders/{orderId:\\d+}/timeline")
    public ResponseEntity<List<AuditEventDTO>> getTimeline(@PathVariable("orderId") String orderId) {
        return ResponseEntity.ok(AuditWebMapper.toDtos(auditEventQuery.timelineOf(orderId)));
    }

    @GetMapping("/user/{email}")
    public ResponseEntity<List<AuditEventDTO>> getByUser(@PathVariable("email") String email) {
        return ResponseEntity.ok(AuditWebMapper.toDtos(auditEventQuery.eventsOfUser(email)));
    }

    @GetMapping("/order/{orderId}")
    public ResponseEntity<List<AuditEventDTO>> getByOrder(@PathVariable("orderId") String orderId) {
        return ResponseEntity.ok(AuditWebMapper.toDtos(auditEventQuery.eventsOfOrder(orderId)));
    }
}
