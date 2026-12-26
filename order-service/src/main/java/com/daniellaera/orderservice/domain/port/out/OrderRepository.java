package com.daniellaera.orderservice.domain.port.out;

import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderFilter;
import com.daniellaera.orderservice.domain.model.OrderSort;
import com.daniellaera.orderservice.domain.model.PageQuery;
import com.daniellaera.orderservice.domain.model.PageResult;

import java.util.Optional;

public interface OrderRepository {
    Order save(Order order);

    Optional<Order> findById(long id);

    /** Sorted by createdAt descending. */
    PageResult<Order> findByUserEmail(String userEmail, PageQuery page);

    /** Ties are broken by id; an order without a total comes last whichever way totals are sorted. */
    PageResult<Order> findAll(OrderFilter filter, OrderSort sort, PageQuery page);
}
