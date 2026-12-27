package com.daniellaera.orderservice.adapter.out.persistence;

import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderFilter;
import com.daniellaera.orderservice.domain.model.OrderNotFoundException;
import com.daniellaera.orderservice.domain.model.OrderSort;
import com.daniellaera.orderservice.domain.model.PageQuery;
import com.daniellaera.orderservice.domain.model.PageResult;
import com.daniellaera.orderservice.domain.port.out.OrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

@Component
@RequiredArgsConstructor
public class OrderPersistenceAdapter implements OrderRepository {

    private final OrderJpaRepository orderJpaRepository;

    @Override
    @Transactional
    public Order save(Order order) {
        if (order.id() == null) {
            return OrderJpaMapper.toDomain(orderJpaRepository.save(OrderJpaMapper.toNewEntity(order)));
        }
        // Existing orders only ever change status, with the reason of a cancellation: update the managed entity, never rebuild the graph
        OrderJpaEntity entity = orderJpaRepository.findById(order.id())
                .orElseThrow(() -> new OrderNotFoundException(order.id()));
        entity.setStatus(order.status());
        entity.setCancellationReason(order.cancellationReason());
        return OrderJpaMapper.toDomain(orderJpaRepository.save(entity));
    }

    @Override
    public Optional<Order> findById(long id) {
        return orderJpaRepository.findById(id).map(OrderJpaMapper::toDomain);
    }

    @Override
    public PageResult<Order> findByUserEmail(String userEmail, PageQuery page) {
        return toPageResult(orderJpaRepository.findByUserEmail(userEmail, newestFirst(page)));
    }

    @Override
    public PageResult<Order> findAll(OrderFilter filter, OrderSort sort, PageQuery page) {
        return toPageResult(orderJpaRepository.findAll(OrderSpecifications.matching(filter),
                PageRequest.of(page.page(), page.size(), toSort(sort))));
    }

    private static Pageable newestFirst(PageQuery page) {
        return PageRequest.of(page.page(), page.size(), toSort(OrderSort.NEWEST_FIRST));
    }

    // the id breaks ties, so that an order is never on two pages, or on none
    private static Sort toSort(OrderSort sort) {
        return switch (sort) {
            case NEWEST_FIRST -> Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));
            case OLDEST_FIRST -> Sort.by(Sort.Order.asc("createdAt"), Sort.Order.asc("id"));
            case HIGHEST_TOTAL -> Sort.by(Sort.Order.desc("totalAmount").nullsLast(), Sort.Order.desc("id"));
            case LOWEST_TOTAL -> Sort.by(Sort.Order.asc("totalAmount").nullsLast(), Sort.Order.desc("id"));
        };
    }

    private static PageResult<Order> toPageResult(Page<OrderJpaEntity> result) {
        return new PageResult<>(
                result.getContent().stream().map(OrderJpaMapper::toDomain).toList(),
                result.getNumber(),
                result.getTotalPages(),
                result.getTotalElements(),
                result.hasNext(),
                result.hasPrevious()
        );
    }
}
