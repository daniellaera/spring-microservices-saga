package com.daniellaera.orderservice.domain.port.in;

import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderExport;
import com.daniellaera.orderservice.domain.model.OrderFilter;
import com.daniellaera.orderservice.domain.model.OrderSort;
import com.daniellaera.orderservice.domain.model.PageQuery;
import com.daniellaera.orderservice.domain.model.PageResult;

public interface ListOrdersQuery {
    PageResult<Order> listOrdersOf(String userEmail, PageQuery page);

    PageResult<Order> listAllOrders(OrderFilter filter, OrderSort sort, PageQuery page);

    /** The same orders as listAllOrders, in one piece, up to the export's cap. */
    OrderExport exportOrders(OrderFilter filter, OrderSort sort);
}
