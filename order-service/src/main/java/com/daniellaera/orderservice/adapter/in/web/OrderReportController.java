package com.daniellaera.orderservice.adapter.in.web;

import com.daniellaera.orderservice.adapter.in.web.dto.OrderStatsDTO;
import com.daniellaera.orderservice.domain.model.OrderExport;
import com.daniellaera.orderservice.domain.model.OrderFilter;
import com.daniellaera.orderservice.domain.model.OrderStatus;
import com.daniellaera.orderservice.domain.port.in.ListOrdersQuery;
import com.daniellaera.orderservice.domain.port.in.OrderStatsQuery;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;

/** The figures and the export behind the admin dashboard. Only the gateway checks that the user is an ADMIN (ADR 4). */
@RestController
@RequestMapping("/orders")
@RequiredArgsConstructor
public class OrderReportController {

    static final String TRUNCATED_HEADER = "X-Export-Truncated";
    private static final MediaType CSV = new MediaType("text", "csv", StandardCharsets.UTF_8);

    private final OrderStatsQuery orderStatsQuery;
    private final ListOrdersQuery listOrdersQuery;

    @GetMapping("/stats")
    public ResponseEntity<OrderStatsDTO> getStats(
            @RequestParam("from") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam("to") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam("zone") String zone) {
        return ResponseEntity.ok(OrderStatsWebMapper.toDto(orderStatsQuery.statsOf(from, to, zoneOf(zone))));
    }

    @GetMapping("/export")
    public ResponseEntity<String> export(
            @RequestParam(name = "status", required = false) OrderStatus status,
            @RequestParam(name = "q", required = false) String q,
            @RequestParam(name = "from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(name = "to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(name = "sort", required = false) String sort) {
        OrderExport export = listOrdersQuery.exportOrders(new OrderFilter(status, q, from, to),
                OrderWebMapper.toSort(sort));
        return ResponseEntity.ok()
                .contentType(CSV)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("orders.csv").build().toString())
                .header(TRUNCATED_HEADER, String.valueOf(export.truncated()))
                .body(OrdersCsv.of(export.orders()));
    }

    // an IANA name only: ZoneId.of would also take offsets such as +02:00, which know no daylight-saving time
    private static ZoneId zoneOf(String zone) {
        if (!ZoneId.getAvailableZoneIds().contains(zone)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown time zone");
        }
        return ZoneId.of(zone);
    }
}
