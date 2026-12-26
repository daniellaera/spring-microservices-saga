package com.daniellaera.orderservice.adapter.out.persistence;

import com.daniellaera.orderservice.domain.model.OrderStatus;
import org.springframework.data.domain.Limit;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface OrderJpaRepository extends JpaRepository<OrderJpaEntity, Long>, JpaSpecificationExecutor<OrderJpaEntity> {
    List<OrderJpaEntity> findByUserEmail(String userEmail);
    Page<OrderJpaEntity> findByUserEmail(String userEmail, Pageable pageable);

    List<OrderJpaEntity> findByStatusAndCreatedAtBeforeOrderByCreatedAtAscIdAsc(OrderStatus status,
                                                                                LocalDateTime createdAt, Limit limit);

    long countByStatusAndCreatedAtBefore(OrderStatus status, LocalDateTime createdAt);
}
