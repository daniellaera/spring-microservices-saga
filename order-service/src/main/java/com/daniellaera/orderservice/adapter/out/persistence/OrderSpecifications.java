package com.daniellaera.orderservice.adapter.out.persistence;

import com.daniellaera.orderservice.domain.model.OrderFilter;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** The all-orders filters as one query; created_at holds UTC, so the instants are compared at UTC. */
final class OrderSpecifications {

    private OrderSpecifications() {
    }

    static Specification<OrderJpaEntity> matching(OrderFilter filter) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (filter.status() != null) {
                predicates.add(cb.equal(root.get("status"), filter.status()));
            }
            if (filter.from() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), UtcTimestamps.toColumn(filter.from())));
            }
            if (filter.to() != null) {
                predicates.add(cb.lessThan(root.get("createdAt"), UtcTimestamps.toColumn(filter.to())));
            }
            if (filter.q() != null && !filter.q().isBlank()) {
                predicates.add(search(root, query, cb, filter.q().trim()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }

    // The order's id (with or without its #), or part of the email or of a product name. An order from before
    // order_items has its product on the order itself; since then that column repeats the first item.
    private static Predicate search(Root<OrderJpaEntity> root, CriteriaQuery<?> query, CriteriaBuilder cb, String q) {
        String pattern = "%" + escapeLike(q.toLowerCase(Locale.ROOT)) + "%";

        Subquery<Integer> item = query.subquery(Integer.class);
        Root<OrderItemJpaEntity> items = item.from(OrderItemJpaEntity.class);
        item.select(cb.literal(1)).where(
                cb.equal(items.get("order"), root),
                cb.like(cb.lower(items.get("productName")), pattern, '\\'));

        List<Predicate> any = new ArrayList<>(List.of(
                cb.like(cb.lower(root.get("userEmail")), pattern, '\\'),
                cb.like(cb.lower(root.get("productName")), pattern, '\\'),
                cb.exists(item)));
        String id = q.startsWith("#") ? q.substring(1) : q;
        if (id.matches("[0-9]{1,18}")) {
            any.add(cb.equal(root.get("id"), Long.valueOf(id)));
        }
        return cb.or(any.toArray(Predicate[]::new));
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
