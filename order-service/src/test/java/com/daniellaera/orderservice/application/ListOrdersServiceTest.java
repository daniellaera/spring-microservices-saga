package com.daniellaera.orderservice.application;

import com.daniellaera.orderservice.application.fakes.InMemoryOrderRepository;
import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderExport;
import com.daniellaera.orderservice.domain.model.OrderFilter;
import com.daniellaera.orderservice.domain.model.OrderItem;
import com.daniellaera.orderservice.domain.model.OrderSort;
import com.daniellaera.orderservice.domain.model.OrderStatus;
import com.daniellaera.orderservice.domain.model.PageQuery;
import com.daniellaera.orderservice.domain.model.PageResult;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ListOrdersServiceTest {

    private final InMemoryOrderRepository repository = new InMemoryOrderRepository();
    private final ListOrdersService service = new ListOrdersService(repository, 2);

    @Test
    void listAllOrders_returnsEveryOrder() {
        save("user@test.com", "MacBook Pro");

        PageResult<Order> result = service.listAllOrders(OrderFilter.none(), OrderSort.NEWEST_FIRST, new PageQuery(0, 10));

        assertThat(result.content()).hasSize(1);
        assertThat(result.content().getFirst().productName()).isEqualTo("MacBook Pro");
        assertThat(result.content().getFirst().status()).isEqualTo(OrderStatus.PENDING);
        assertThat(result.content().getFirst().userEmail()).isEqualTo("user@test.com");
    }

    @Test
    void listAllOrders_returnsPageMetadata() {
        save("user@test.com", "MacBook Pro");

        PageResult<Order> result = service.listAllOrders(OrderFilter.none(), OrderSort.NEWEST_FIRST, new PageQuery(0, 10));

        assertThat(result.content()).hasSize(1);
        assertThat(result.page()).isEqualTo(0);
        assertThat(result.totalPages()).isEqualTo(1);
        assertThat(result.totalElements()).isEqualTo(1);
        assertThat(result.hasNext()).isFalse();
        assertThat(result.hasPrevious()).isFalse();
    }

    @Test
    void listOrdersOf_returnsOnlyThatUsersOrders() {
        save("user@test.com", "MacBook Pro");
        save("other@test.com", "iPad");

        PageResult<Order> result = service.listOrdersOf("user@test.com", new PageQuery(0, 10));

        assertThat(result.content()).hasSize(1);
        assertThat(result.content().getFirst().userEmail()).isEqualTo("user@test.com");
        assertThat(result.content().getFirst().productName()).isEqualTo("MacBook Pro");
        assertThat(result.totalElements()).isEqualTo(1);
        assertThat(result.page()).isEqualTo(0);
    }

    @Test
    void listOrdersOf_pagesNewestFirst() {
        Order first = save("user@test.com", "First");
        Order second = save("user@test.com", "Second");
        Order third = save("user@test.com", "Third");

        PageResult<Order> page0 = service.listOrdersOf("user@test.com", new PageQuery(0, 2));
        PageResult<Order> page1 = service.listOrdersOf("user@test.com", new PageQuery(1, 2));

        assertThat(page0.content()).extracting(Order::id).containsExactly(third.id(), second.id());
        assertThat(page0.hasNext()).isTrue();
        assertThat(page1.content()).extracting(Order::id).containsExactly(first.id());
        assertThat(page1.hasPrevious()).isTrue();
        assertThat(page1.totalPages()).isEqualTo(2);
    }

    @Test
    void listAllOrders_passesTheFilterAndTheSortOn() {
        Order first = save("user@test.com", "First");
        Order second = save("user@test.com", "Second");
        second.applyPaymentResult(true);
        repository.save(second);

        assertThat(service.listAllOrders(new OrderFilter(OrderStatus.CONFIRMED, null, null, null),
                OrderSort.NEWEST_FIRST, new PageQuery(0, 10)).content()).extracting(Order::id).containsExactly(second.id());
        assertThat(service.listAllOrders(OrderFilter.none(), OrderSort.OLDEST_FIRST, new PageQuery(0, 10)).content())
                .extracting(Order::id).containsExactly(first.id(), second.id());
    }

    @Test
    void exportOrders_stopsAtTheMaximum_andSaysSo() {
        save("user@test.com", "First");
        Order second = save("user@test.com", "Second");

        OrderExport whole = service.exportOrders(OrderFilter.none(), OrderSort.NEWEST_FIRST);
        assertThat(whole.orders()).hasSize(2);
        assertThat(whole.truncated()).isFalse();

        Order third = save("user@test.com", "Third");
        OrderExport cut = service.exportOrders(OrderFilter.none(), OrderSort.NEWEST_FIRST);
        assertThat(cut.orders()).extracting(Order::id).containsExactly(third.id(), second.id());
        assertThat(cut.truncated()).isTrue();
    }

    private Order save(String userEmail, String productName) {
        return repository.save(Order.place(userEmail, null, List.of(OrderItem.of(productName, 1, BigDecimal.TEN))));
    }
}
