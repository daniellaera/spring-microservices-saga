package com.daniellaera.orderservice.adapter.out.persistence;

import com.daniellaera.orderservice.TestcontainersConfiguration;
import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderBucket;
import com.daniellaera.orderservice.domain.model.OrderTotals;
import com.daniellaera.orderservice.domain.model.ProductSales;
import com.daniellaera.orderservice.domain.model.StatsPeriod;
import com.daniellaera.orderservice.domain.model.StuckOrders;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The figures against a dataset small enough to work out by hand. The expected values below were written from this
 * table, not from what the queries answered.
 *
 * <pre>
 * Zurich, 28 to 30 March 2026; summer time starts on the 29th, which has 23 hours
 *   placed (UTC)          Zurich              status     total    items
 *   27 March 22:59:59     27th, 23:59:59      CONFIRMED  1000.00  before the period
 *   27 March 23:00        28th, midnight      CONFIRMED   100.00  1 iPhone at 100
 *   28 March 22:59:59     28th, 23:59:59      CANCELLED    50.00  1 Case at 50
 *   28 March 23:00        29th, midnight      CONFIRMED   250.50  2 iPhone at 100, 1 Case at 50.50
 *   29 March 21:59:59     29th, 23:59:59      PENDING      75.00  1 iPad at 75
 *   29 March 22:00        30th, midnight      CONFIRMED    90.30  before order_items: 3 iPad
 *   30 March 10:00        30th, noon          CONFIRMED     NULL  before order_items and amounts: 1 iPad
 *   30 March 22:00        31st, midnight      CONFIRMED   500.00  after the period
 * </pre>
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfiguration.class, OrderStatsJdbcAdapter.class})
class OrderStatsJdbcAdapterITTest {

    private static final ZoneId ZURICH = ZoneId.of("Europe/Zurich");
    private static final Instant FROM = Instant.parse("2026-03-27T23:00:00Z");
    private static final Instant TO = Instant.parse("2026-03-30T22:00:00Z");

    @Autowired
    private OrderStatsJdbcAdapter adapter;

    @Autowired
    private JdbcClient jdbcClient;

    @Test
    void totals_ofTheThreeDays() {
        insertTheTable();

        OrderTotals totals = adapter.totals(FROM, TO);

        // revenue 100 + 250.50 + 90.30
        assertThat(totals).isEqualTo(new OrderTotals(6, 4, 1, 1, new BigDecimal("440.80"), 1));
        // 4 of the 5 finished; 440.80 / 4
        assertThat(totals.confirmationRate()).isEqualByComparingTo("0.8");
        assertThat(totals.averageOrderValue()).isEqualByComparingTo("110.20");
    }

    @Test
    void series_putsMidnightInTheDayThatStarts_alsoAroundTheChangeToSummerTime() {
        insertTheTable();

        List<OrderBucket> series = adapter.series(
                StatsPeriod.upToNow(FROM, TO, ZURICH, TO).bucketStarts(), TO);

        assertThat(series).containsExactly(
                new OrderBucket(Instant.parse("2026-03-27T23:00:00Z"), new BigDecimal("100.00"), 1, 1, 0),
                new OrderBucket(Instant.parse("2026-03-28T23:00:00Z"), new BigDecimal("250.50"), 1, 0, 1),
                new OrderBucket(Instant.parse("2026-03-29T22:00:00Z"), new BigDecimal("90.30"), 2, 0, 0));
    }

    @Test
    void topProducts_countItems_andThePlainProductOfAnOrderWithoutAny() {
        insertTheTable();

        assertThat(adapter.topProducts(FROM, TO, 5)).containsExactly(
                new ProductSales("iPhone", 3, new BigDecimal("300.00")),
                new ProductSales("iPad", 4, new BigDecimal("90.30")),
                new ProductSales("Case", 1, new BigDecimal("50.50")));
        assertThat(adapter.topProducts(FROM, TO, 1)).extracting(ProductSales::productName).containsExactly("iPhone");
    }

    @Test
    void theHourThatHappensTwice_isTwoBuckets() {
        // 25 October 2026 in Zurich: 02:30 summer time, then 02:30 winter time an hour later
        order("2026-10-25T00:30:00", "CONFIRMED", "10.00", "Case", 1);
        order("2026-10-25T01:30:00", "CONFIRMED", "20.00", "Case", 1);
        Instant from = Instant.parse("2026-10-24T22:00:00Z");
        Instant to = Instant.parse("2026-10-25T23:00:00Z");

        List<OrderBucket> hours = adapter.series(StatsPeriod.upToNow(from, to, ZURICH, to).bucketStarts(), to);

        assertThat(hours).hasSize(25);
        assertThat(hours.get(2).revenue()).isEqualByComparingTo("10");
        assertThat(hours.get(3).revenue()).isEqualByComparingTo("20");
        assertThat(hours).extracting(OrderBucket::confirmed).filteredOn(confirmed -> confirmed > 0).hasSize(2);
    }

    @Test
    void anEmptyPeriod_isZeros_notNothing() {
        List<Instant> starts = StatsPeriod.upToNow(FROM, TO, ZURICH, TO).bucketStarts();

        assertThat(adapter.totals(FROM, TO)).isEqualTo(new OrderTotals(0, 0, 0, 0, BigDecimal.ZERO, 0));
        assertThat(adapter.series(starts, TO)).hasSize(3)
                .allSatisfy(day -> assertThat(day.revenue()).isEqualByComparingTo("0"))
                .extracting(OrderBucket::start).containsExactlyElementsOf(starts);
        assertThat(adapter.topProducts(FROM, TO, 5)).isEmpty();
        assertThat(adapter.pendingSince(TO, 10)).isEqualTo(new StuckOrders(0, List.of()));
    }

    @Test
    void pendingSince_countsAll_andListsTheOldest() {
        long second = order("2026-03-02T10:00:00", "PENDING", "10.00", "Case", 1);
        long first = order("2026-03-01T10:00:00", "PENDING", "10.00", "Case", 1);
        order("2026-03-03T10:00:00", "PENDING", "10.00", "Case", 1);
        order("2026-03-01T10:00:00", "CONFIRMED", "10.00", "Case", 1);
        order("2026-03-04T10:00:00", "PENDING", "10.00", "Case", 1); // not before

        StuckOrders stuck = adapter.pendingSince(Instant.parse("2026-03-04T10:00:00Z"), 2);

        assertThat(stuck.count()).isEqualTo(3);
        assertThat(stuck.oldest()).extracting(Order::id).containsExactly(first, second);
    }

    private void insertTheTable() {
        item(order("2026-03-27T22:59:59", "CONFIRMED", "1000.00", "iPhone", 10), "iPhone", 10, "1000.00");
        item(order("2026-03-27T23:00:00", "CONFIRMED", "100.00", "iPhone", 1), "iPhone", 1, "100.00");
        item(order("2026-03-28T22:59:59", "CANCELLED", "50.00", "Case", 1), "Case", 1, "50.00");
        long twoItems = order("2026-03-28T23:00:00", "CONFIRMED", "250.50", "iPhone", 2);
        item(twoItems, "iPhone", 2, "200.00");
        item(twoItems, "Case", 1, "50.50");
        item(order("2026-03-29T21:59:59", "PENDING", "75.00", "iPad", 1), "iPad", 1, "75.00");
        order("2026-03-29T22:00:00", "CONFIRMED", "90.30", "iPad", 3);
        order("2026-03-30T10:00:00", "CONFIRMED", null, "iPad", 1);
        item(order("2026-03-30T22:00:00", "CONFIRMED", "500.00", "iPhone", 5), "iPhone", 5, "500.00");
    }

    private long order(String createdAtUtc, String status, String total, String product, int quantity) {
        return jdbcClient.sql("""
                        INSERT INTO orders (product_name, quantity, status, total_amount, user_email, created_at)
                        VALUES (?, ?, ?, ?, 'customer@example.com', ?) RETURNING id""")
                .params(product, quantity, status, total == null ? null : new BigDecimal(total),
                        LocalDateTime.parse(createdAtUtc))
                .query(Long.class).single();
    }

    private void item(long orderId, String product, int quantity, String total) {
        BigDecimal amount = new BigDecimal(total);
        jdbcClient.sql("INSERT INTO order_items (order_id, product_name, quantity, price, total_amount) VALUES (?, ?, ?, ?, ?)")
                .params(orderId, product, quantity, amount.divide(BigDecimal.valueOf(quantity)), amount)
                .update();
    }
}
