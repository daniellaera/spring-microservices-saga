package com.daniellaera.orderservice.adapter.in.web;

import com.daniellaera.orderservice.adapter.in.web.dto.OrderStatsDTO;
import com.daniellaera.orderservice.domain.model.OrderStats;
import com.daniellaera.orderservice.domain.model.OrderTotals;
import com.daniellaera.orderservice.domain.model.StatsPeriod;

final class OrderStatsWebMapper {

    private OrderStatsWebMapper() {
    }

    static OrderStatsDTO toDto(OrderStats stats) {
        return new OrderStatsDTO(
                stats.period().zone().getId(),
                stats.period().bucket(),
                figures(stats.period(), stats.totals()),
                figures(stats.previousPeriod(), stats.previousTotals()),
                stats.series().stream()
                        .map(b -> new OrderStatsDTO.Bucket(b.start(), b.revenue(), b.confirmed(), b.cancelled(), b.pending()))
                        .toList(),
                stats.topProducts().stream()
                        .map(p -> new OrderStatsDTO.Product(p.productName(), p.units(), p.revenue()))
                        .toList(),
                new OrderStatsDTO.Stuck(stats.stuck().count(), stats.stuck().oldest().stream()
                        .map(o -> new OrderStatsDTO.StuckOrder(o.id(), o.userEmail(), o.totalAmount(),
                                OrderWebMapper.placedAt(o)))
                        .toList()));
    }

    private static OrderStatsDTO.Figures figures(StatsPeriod period, OrderTotals totals) {
        return new OrderStatsDTO.Figures(period.from(), period.to(), totals.placed(), totals.confirmed(),
                totals.cancelled(), totals.pending(), totals.revenue(), totals.confirmationRate(),
                totals.averageOrderValue(), totals.confirmedWithoutAmount());
    }
}
