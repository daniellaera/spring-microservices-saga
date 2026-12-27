package com.daniellaera.orderservice.adapter.out.persistence;

import com.daniellaera.orderservice.TestcontainersConfiguration;
import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderFilter;
import com.daniellaera.orderservice.domain.model.OrderItem;
import com.daniellaera.orderservice.domain.model.OrderSort;
import com.daniellaera.orderservice.domain.model.OrderStatus;
import com.daniellaera.orderservice.domain.model.PageQuery;
import com.daniellaera.orderservice.domain.model.PageResult;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.context.annotation.Import;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.TimeZone;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfiguration.class, OrderPersistenceAdapter.class})
class OrderPersistenceAdapterITTest {

    @Autowired
    private OrderPersistenceAdapter adapter;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void save_newOrder_roundTripsWithItems() {
        Order saved = adapter.save(Order.place("user@test.com", "pi_123", List.of(
                OrderItem.of("iPhone 16", 2, new BigDecimal("999.99")),
                OrderItem.of("AirPods", 1, new BigDecimal("249.99")))));
        entityManager.flush();
        entityManager.clear();

        Order loaded = adapter.findById(saved.id()).orElseThrow();

        assertThat(saved.id()).isNotNull();
        assertThat(saved.createdAt()).isNotNull();
        assertThat(loaded.userEmail()).isEqualTo("user@test.com");
        assertThat(loaded.paymentIntentId()).isEqualTo("pi_123");
        assertThat(loaded.status()).isEqualTo(OrderStatus.PENDING);
        assertThat(loaded.totalAmount()).isEqualByComparingTo("2249.97");
        assertThat(loaded.productName()).isEqualTo("iPhone 16");
        assertThat(loaded.quantity()).isEqualTo(2);
        assertThat(loaded.price()).isEqualByComparingTo("999.99");
        assertThat(loaded.items()).extracting(OrderItem::productName).containsExactlyInAnyOrder("iPhone 16", "AirPods");
        assertThat(loaded.items()).allSatisfy(item -> assertThat(item.id()).isNotNull());
    }

    @Test
    void findById_unknownId_isEmpty() {
        assertThat(adapter.findById(999_999L)).isEmpty();
    }

    @Test
    void save_existingOrder_updatesStatusOnly() {
        Order saved = adapter.save(Order.place("user@test.com", "pi_123", List.of(
                OrderItem.of("iPhone 16", 2, new BigDecimal("999.99")))));
        entityManager.flush();
        entityManager.clear();
        // As stored: the column has microsecond precision, the JVM clock may have nanoseconds
        LocalDateTime storedCreatedAt = adapter.findById(saved.id()).orElseThrow().createdAt();

        // A stale or partial view of the order must not overwrite anything but the status
        Order changed = Order.restore(saved.id(), "someone@else.com", null, OrderStatus.PENDING,
                BigDecimal.ONE, null, "Other", 9, BigDecimal.TEN, List.of());
        changed.applyPaymentResult(true);
        adapter.save(changed);
        entityManager.flush();
        entityManager.clear();

        Order loaded = adapter.findById(saved.id()).orElseThrow();
        assertThat(loaded.status()).isEqualTo(OrderStatus.CONFIRMED);
        assertThat(loaded.userEmail()).isEqualTo("user@test.com");
        assertThat(loaded.paymentIntentId()).isEqualTo("pi_123");
        assertThat(loaded.totalAmount()).isEqualByComparingTo("1999.98");
        assertThat(loaded.productName()).isEqualTo("iPhone 16");
        assertThat(loaded.items()).hasSize(1);
        assertThat(loaded.createdAt()).isEqualTo(storedCreatedAt);
    }

    @Test
    void save_cancelledOrder_storesTheReason() {
        Order order = adapter.save(Order.place("user@test.com", "pi_124", List.of(OrderItem.of("iPhone 16", 1, BigDecimal.ONE))));
        assertThat(order.cancellationReason()).isNull();

        order.applyPaymentResult(false, "PRICE_MISMATCH");
        adapter.save(order);
        entityManager.flush();
        entityManager.clear();

        Order loaded = adapter.findById(order.id()).orElseThrow();
        assertThat(loaded.status()).isEqualTo(OrderStatus.CANCELLED);
        assertThat(loaded.cancellationReason()).isEqualTo("PRICE_MISMATCH");
    }

    @Test
    void findAll_pagesNewestFirst() {
        Long oldest = persistAt("alice@test.com", LocalDateTime.of(2025, 1, 1, 10, 0));
        Long newest = persistAt("bob@test.com", LocalDateTime.of(2025, 3, 1, 10, 0));
        Long middle = persistAt("alice@test.com", LocalDateTime.of(2025, 2, 1, 10, 0));

        PageResult<Order> first = adapter.findAll(OrderFilter.none(), OrderSort.NEWEST_FIRST, new PageQuery(0, 2));
        PageResult<Order> second = adapter.findAll(OrderFilter.none(), OrderSort.NEWEST_FIRST, new PageQuery(1, 2));

        assertThat(first.content()).extracting(Order::id).containsExactly(newest, middle);
        assertThat(first.page()).isEqualTo(0);
        assertThat(first.totalPages()).isEqualTo(2);
        assertThat(first.totalElements()).isEqualTo(3);
        assertThat(first.hasNext()).isTrue();
        assertThat(first.hasPrevious()).isFalse();
        assertThat(second.content()).extracting(Order::id).containsExactly(oldest);
        assertThat(second.hasNext()).isFalse();
        assertThat(second.hasPrevious()).isTrue();
    }

    @Test
    void findByUserEmail_filtersAndSortsNewestFirst() {
        Long older = persistAt("alice@test.com", LocalDateTime.of(2025, 1, 1, 10, 0));
        persistAt("bob@test.com", LocalDateTime.of(2025, 3, 1, 10, 0));
        Long newer = persistAt("alice@test.com", LocalDateTime.of(2025, 2, 1, 10, 0));

        PageResult<Order> result = adapter.findByUserEmail("alice@test.com", new PageQuery(0, 10));

        assertThat(result.content()).extracting(Order::id).containsExactly(newer, older);
        assertThat(result.content()).allSatisfy(o -> assertThat(o.userEmail()).isEqualTo("alice@test.com"));
        assertThat(result.totalElements()).isEqualTo(2);
        assertThat(result.totalPages()).isEqualTo(1);
    }

    @Test
    void findAll_filtersByStatusAndPeriod_theEndExcluded() {
        Long atStart = persistAt("a@test.com", LocalDateTime.of(2025, 3, 1, 0, 0));
        Long confirmed = persistAt("a@test.com", LocalDateTime.of(2025, 3, 1, 12, 0));
        persistAt("a@test.com", LocalDateTime.of(2025, 3, 2, 0, 0));
        confirm(confirmed);
        Instant from = Instant.parse("2025-03-01T00:00:00Z");
        Instant to = Instant.parse("2025-03-02T00:00:00Z");

        assertThat(ids(new OrderFilter(null, null, from, to))).containsExactly(confirmed, atStart);
        assertThat(ids(new OrderFilter(OrderStatus.CONFIRMED, null, from, to))).containsExactly(confirmed);
        assertThat(ids(new OrderFilter(OrderStatus.CANCELLED, null, null, null))).isEmpty();
    }

    @Test
    void findAll_searchesTheIdTheEmailAndEveryProduct() {
        Long first = adapter.save(Order.place("alice@test.com", null, List.of(
                OrderItem.of("iPhone 16", 1, BigDecimal.TEN), OrderItem.of("Case 100%", 1, BigDecimal.ONE)))).id();
        Long second = adapter.save(Order.place("bob_b@test.com", null, List.of(
                OrderItem.of("iPad", 1, BigDecimal.TEN)))).id();
        entityManager.flush();
        entityManager.clear();

        assertThat(search("#" + first)).containsExactly(first);
        assertThat(search(" " + second + " ")).contains(second);
        assertThat(search("ALICE")).containsExactly(first);
        assertThat(search("ipad")).containsExactly(second);
        assertThat(search("case")).as("not the first item").containsExactly(first);
        // the wildcards of LIKE are ordinary characters
        assertThat(search("100%")).containsExactly(first);
        assertThat(search("%")).containsExactly(first);
        assertThat(search("bob_b")).containsExactly(second);
        assertThat(search("alic_")).isEmpty();
        // longer than any id
        assertThat(search("99999999999999999999")).isEmpty();
    }

    @Test
    void findAll_sortsByTotal_ordersWithoutOneLast_andTiesById() {
        LocalDateTime sameTime = LocalDateTime.of(2025, 1, 1, 10, 0);
        Long ten = persistAt("a@test.com", sameTime);
        Long alsoTen = persistAt("a@test.com", sameTime);
        Long none = persistAt("a@test.com", sameTime);
        Long hundred = persistAt("a@test.com", sameTime);
        update("update orders set total_amount = null where id = :id", none);
        update("update orders set total_amount = 100 where id = :id", hundred);

        assertThat(sorted(OrderSort.HIGHEST_TOTAL)).containsExactly(hundred, alsoTen, ten, none);
        assertThat(sorted(OrderSort.LOWEST_TOTAL)).containsExactly(alsoTen, ten, hundred, none);
        assertThat(sorted(OrderSort.NEWEST_FIRST)).containsExactly(hundred, none, alsoTen, ten);
        assertThat(sorted(OrderSort.OLDEST_FIRST)).containsExactly(ten, alsoTen, none, hundred);
    }

    // It used to be one query per order for its items: 22 statements for this page
    @Test
    void aPageOfOrders_loadsItsItemsInOneQuery() {
        for (int i = 0; i < 25; i++) {
            persistAt("a@test.com", LocalDateTime.of(2025, 1, 1, 10, i));
        }
        Statistics statistics = entityManager.getEntityManager().getEntityManagerFactory()
                .unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        statistics.clear();

        PageResult<Order> page = adapter.findAll(OrderFilter.none(), OrderSort.NEWEST_FIRST, new PageQuery(0, 20));

        assertThat(page.content()).hasSize(20).allSatisfy(o -> assertThat(o.items()).hasSize(1));
        assertThat(statistics.getPrepareStatementCount()).as("the page, its items, the count").isEqualTo(3);
    }

    @Test
    void createdAt_isStoredInUtc_whateverTheZoneOfTheJvm() {
        TimeZone zone = TimeZone.getDefault();
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("Asia/Tokyo"));
            LocalDateTime createdAt = adapter.save(Order.place("a@test.com", null, List.of(
                    OrderItem.of("Item", 1, BigDecimal.TEN)))).createdAt();

            assertThat(createdAt).isCloseTo(LocalDateTime.now(ZoneOffset.UTC), within(1, ChronoUnit.MINUTES));
        } finally {
            TimeZone.setDefault(zone);
        }
    }

    private List<Long> ids(OrderFilter filter) {
        return adapter.findAll(filter, OrderSort.NEWEST_FIRST, new PageQuery(0, 10)).content().stream()
                .map(Order::id).toList();
    }

    private List<Long> search(String q) {
        return ids(new OrderFilter(null, q, null, null));
    }

    private List<Long> sorted(OrderSort sort) {
        return adapter.findAll(OrderFilter.none(), sort, new PageQuery(0, 10)).content().stream()
                .map(Order::id).toList();
    }

    private void confirm(Long id) {
        update("update orders set status = 'CONFIRMED' where id = :id", id);
    }

    private void update(String sql, Long id) {
        entityManager.getEntityManager().createNativeQuery(sql).setParameter("id", id).executeUpdate();
        entityManager.clear();
    }

    // createdAt comes from @PrePersist, so pin it afterwards to make the sort deterministic
    private Long persistAt(String userEmail, LocalDateTime createdAt) {
        Long id = adapter.save(Order.place(userEmail, null, List.of(
                OrderItem.of("Item", 1, new BigDecimal("10.00"))))).id();
        entityManager.flush();
        entityManager.getEntityManager()
                .createNativeQuery("update orders set created_at = :createdAt where id = :id")
                .setParameter("createdAt", createdAt)
                .setParameter("id", id)
                .executeUpdate();
        entityManager.clear();
        return id;
    }
}
