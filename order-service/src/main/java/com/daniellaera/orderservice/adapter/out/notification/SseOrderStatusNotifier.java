package com.daniellaera.orderservice.adapter.out.notification;

import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.port.out.OrderStatusNotifier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Component
@RequiredArgsConstructor
@Slf4j
public class SseOrderStatusNotifier implements OrderStatusNotifier {

    static final String ORDER_PLACED = "order-placed";
    static final String ORDER_STATUS_CHANGED = "order-status-changed";

    private final SseEmitterRegistry sseEmitterRegistry;

    @Override
    public void orderPlaced(Order order) {
        AdminOrderUpdate update = AdminOrderUpdate.of(order);
        Runnable push = () -> pushQuietly(order, () -> sseEmitterRegistry.pushToAdmins(ORDER_PLACED, update));
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            push.run();
            return;
        }
        // an order whose transaction rolls back never existed: no admin may see it
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                push.run();
            }
        });
    }

    @Override
    public void statusChanged(Order order) {
        pushQuietly(order, () -> {
            OrderStatusUpdate update = new OrderStatusUpdate(order.id(), order.status().name(), order.userEmail());
            if (order.userEmail() != null) {
                sseEmitterRegistry.pushToUser(order.userEmail(), update);
            } else {
                sseEmitterRegistry.pushToAll(update);
            }
        });
        pushQuietly(order, () -> sseEmitterRegistry.pushToAdmins(ORDER_STATUS_CHANGED, AdminOrderUpdate.of(order)));
        log.info("=== SSE: pushed status {} for orderId {}", order.status(), order.id());
    }

    private static void pushQuietly(Order order, Runnable push) {
        try {
            push.run();
        } catch (Exception e) {
            log.warn("=== SSE: push failed for orderId {}: {}", order.id(), e.getMessage());
        }
    }
}
