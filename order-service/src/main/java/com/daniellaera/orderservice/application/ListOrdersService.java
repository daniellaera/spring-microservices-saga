package com.daniellaera.orderservice.application;

import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderExport;
import com.daniellaera.orderservice.domain.model.OrderFilter;
import com.daniellaera.orderservice.domain.model.OrderSort;
import com.daniellaera.orderservice.domain.model.PageQuery;
import com.daniellaera.orderservice.domain.model.PageResult;
import com.daniellaera.orderservice.domain.port.in.ListOrdersQuery;
import com.daniellaera.orderservice.domain.port.out.OrderRepository;

public class ListOrdersService implements ListOrdersQuery {

    private final OrderRepository orderRepository;
    private final int maxExportedOrders;

    public ListOrdersService(OrderRepository orderRepository, int maxExportedOrders) {
        this.orderRepository = orderRepository;
        this.maxExportedOrders = maxExportedOrders;
    }

    @Override
    public PageResult<Order> listOrdersOf(String userEmail, PageQuery page) {
        return orderRepository.findByUserEmail(userEmail, page);
    }

    @Override
    public PageResult<Order> listAllOrders(OrderFilter filter, OrderSort sort, PageQuery page) {
        return orderRepository.findAll(filter, sort, page);
    }

    @Override
    public OrderExport exportOrders(OrderFilter filter, OrderSort sort) {
        PageResult<Order> first = orderRepository.findAll(filter, sort, new PageQuery(0, maxExportedOrders));
        return new OrderExport(first.content(), first.hasNext());
    }
}
