package com.daniellaera.orderservice.adapter.in.web;

import com.daniellaera.orderservice.domain.model.Order;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Orders as CSV (RFC 4180), one line per order. Emails and product names are typed by users: a cell that a
 * spreadsheet would run as a formula starts with an apostrophe instead, which makes it text.
 */
final class OrdersCsv {

    private static final String HEADER = "order_id,placed_at,status,customer,items,total_eur,payment_intent";
    private static final String FORMULA_STARTS = "=+-@\t\r";

    private OrdersCsv() {
    }

    static String of(List<Order> orders) {
        return Stream.concat(Stream.of(HEADER), orders.stream().map(OrdersCsv::line))
                .collect(Collectors.joining("\r\n", "", "\r\n"));
    }

    private static String line(Order order) {
        return String.join(",",
                order.id().toString(),
                order.createdAt() != null ? OrderWebMapper.placedAt(order).toString() : "",
                order.status().name(),
                text(order.userEmail()),
                text(items(order)),
                order.totalAmount() != null ? order.totalAmount().toPlainString() : "",
                text(order.paymentIntentId()));
    }

    // an order from before order_items has its one product on the order itself
    private static String items(Order order) {
        return order.items().isEmpty()
                ? order.quantity() + " x " + order.productName()
                : order.items().stream()
                        .map(item -> item.quantity() + " x " + item.productName())
                        .collect(Collectors.joining("; "));
    }

    static String text(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        String safe = FORMULA_STARTS.indexOf(value.charAt(0)) >= 0 ? "'" + value : value;
        return safe.chars().anyMatch(c -> c == ',' || c == '"' || c == '\n' || c == '\r')
                ? '"' + safe.replace("\"", "\"\"") + '"'
                : safe;
    }
}
