package com.daniellaera.orderservice.domain.model;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public class Order {

    private final Long id;
    private final String userEmail;
    private final String paymentIntentId;
    private final String productName;
    private final int quantity;
    private final BigDecimal price;
    private final List<OrderItem> items;
    private final BigDecimal totalAmount;
    private final LocalDateTime createdAt;
    private OrderStatus status;
    private String cancellationReason;

    private Order(Long id, String userEmail, String paymentIntentId, OrderStatus status, String cancellationReason,
                  BigDecimal totalAmount, LocalDateTime createdAt, String productName, int quantity, BigDecimal price,
                  List<OrderItem> items) {
        this.id = id;
        this.userEmail = userEmail;
        this.paymentIntentId = paymentIntentId;
        this.status = status;
        this.cancellationReason = cancellationReason;
        this.totalAmount = totalAmount;
        this.createdAt = createdAt;
        this.productName = productName;
        this.quantity = quantity;
        this.price = price;
        this.items = items == null ? List.of() : List.copyOf(items);
    }

    public static Order place(String userEmail, String paymentIntentId, List<OrderItem> items) {
        if (items == null || items.isEmpty()) {
            throw new EmptyOrderException();
        }
        BigDecimal totalAmount = items.stream()
                .map(OrderItem::totalAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        OrderItem first = items.get(0);
        return new Order(null, userEmail, paymentIntentId, OrderStatus.PENDING, null, totalAmount, null,
                first.productName(), first.quantity(), first.price(), items);
    }

    /**
     * Rebuilds an order from persistence. Only the persistence mapper should call this.
     */
    public static Order restore(Long id, String userEmail, String paymentIntentId, OrderStatus status,
                                BigDecimal totalAmount, LocalDateTime createdAt,
                                String productName, int quantity, BigDecimal price, List<OrderItem> items,
                                String cancellationReason) {
        return new Order(id, userEmail, paymentIntentId, status, cancellationReason, totalAmount, createdAt,
                productName, quantity, price, items);
    }

    /** An order without a cancellation reason. */
    public static Order restore(Long id, String userEmail, String paymentIntentId, OrderStatus status,
                                BigDecimal totalAmount, LocalDateTime createdAt,
                                String productName, int quantity, BigDecimal price, List<OrderItem> items) {
        return restore(id, userEmail, paymentIntentId, status, totalAmount, createdAt, productName, quantity, price,
                items, null);
    }

    /**
     * Confirms or cancels a PENDING order. An order that is already CONFIRMED or CANCELLED keeps its status: a
     * redelivered or replayed payment result must not flip it.
     *
     * @param reason why the order is cancelled, null when that is not known; ignored for a confirmed order
     * @return true if the status changed, false if the order was no longer PENDING
     */
    public boolean applyPaymentResult(boolean succeeded, String reason) {
        if (status != OrderStatus.PENDING) {
            return false;
        }
        status = succeeded ? OrderStatus.CONFIRMED : OrderStatus.CANCELLED;
        cancellationReason = succeeded ? null : reason;
        return true;
    }

    /** {@link #applyPaymentResult(boolean, String)} without a reason. */
    public boolean applyPaymentResult(boolean succeeded) {
        return applyPaymentResult(succeeded, null);
    }

    public void ensureReadableBy(String requesterEmail, boolean admin) {
        // Throws NullPointerException for a non-admin when the order has no email (current behaviour)
        if (!admin && !userEmail.equals(requesterEmail)) {
            throw new OrderAccessDeniedException();
        }
    }

    public Long id() {
        return id;
    }

    public String userEmail() {
        return userEmail;
    }

    public String paymentIntentId() {
        return paymentIntentId;
    }

    public OrderStatus status() {
        return status;
    }

    /** Why inventory rejected the order; null when it was not cancelled, or for a reason nobody recorded. */
    public String cancellationReason() {
        return cancellationReason;
    }

    public BigDecimal totalAmount() {
        return totalAmount;
    }

    public LocalDateTime createdAt() {
        return createdAt;
    }

    public List<OrderItem> items() {
        return items;
    }

    /**
     * Persisted legacy single-item snapshot, the only item data for orders created before V6 (no order_items rows).
     * For orders placed since, it is the first item.
     */
    public String productName() {
        return productName;
    }

    /**
     * Persisted legacy single-item snapshot, the only item data for orders created before V6 (no order_items rows).
     * For orders placed since, it is the first item.
     */
    public int quantity() {
        return quantity;
    }

    /**
     * Persisted legacy single-item snapshot, the only item data for orders created before V6 (no order_items rows).
     * For orders placed since, it is the first item.
     */
    public BigDecimal price() {
        return price;
    }
}
