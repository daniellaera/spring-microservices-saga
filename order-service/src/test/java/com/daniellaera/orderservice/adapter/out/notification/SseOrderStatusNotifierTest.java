package com.daniellaera.orderservice.adapter.out.notification;

import com.daniellaera.orderservice.domain.model.Order;
import com.daniellaera.orderservice.domain.model.OrderItem;
import com.daniellaera.orderservice.domain.model.OrderStatus;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.math.BigDecimal;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class SseOrderStatusNotifierTest {

    private final SseEmitterRegistry registry = mock(SseEmitterRegistry.class);
    private final SseOrderStatusNotifier notifier = new SseOrderStatusNotifier(registry);

    @Test
    void orderWithEmail_isPushedToThatUser() {
        notifier.statusChanged(order("user@test.com"));

        verify(registry).pushToUser("user@test.com", new OrderStatusUpdate(7L, "CONFIRMED", "user@test.com"));
        verify(registry, times(1)).pushToUser(anyString(), any());
    }

    @Test
    void orderWithoutEmail_isPushedToNoCustomer_butToTheAdmins() {
        // was orderWithoutEmail_isPushedToAll: every connected customer was told about it
        List<String> customer = new CopyOnWriteArrayList<>();
        List<String> admin = new CopyOnWriteArrayList<>();
        Iterator<List<String>> inboxes = List.of(customer, admin).iterator();
        SseEmitterRegistry connected = new SseEmitterRegistry() {
            @Override
            protected SseEmitter createEmitter() {
                return emitterTo(inboxes.next());
            }
        };
        connected.register("somebody@test.com");
        connected.registerAdmin("admin@test.com");

        new SseOrderStatusNotifier(connected).statusChanged(order(null));
        // each connection is written in order: once this has arrived, so has anything before it
        connected.pushToUser("somebody@test.com", "the next message");

        await().untilAsserted(() -> assertThat(customer).last().asString().contains("the next message"));
        assertThat(customer).noneMatch(message -> message.contains("CONFIRMED"));
        await().untilAsserted(() -> assertThat(admin).last().asString().contains("order-status-changed").contains("CONFIRMED"));
    }

    private static SseEmitter emitterTo(List<String> inbox) {
        return new SseEmitter() {
            @Override
            public void send(SseEventBuilder builder) {
                inbox.add(builder.build().stream().map(part -> part.getData().toString()).collect(Collectors.joining()));
            }
        };
    }

    @Test
    void everyStatusChange_goesToTheAdminsToo() {
        notifier.statusChanged(order("user@test.com"));

        verify(registry).pushToAdmins("order-status-changed",
                new AdminOrderUpdate(7L, "CONFIRMED", "user@test.com", BigDecimal.TEN, null));
    }

    @Test
    void aFailedPushToTheCustomer_doesNotKeepItFromTheAdmins() {
        doThrow(new IllegalStateException("emitter gone")).when(registry).pushToUser(anyString(), any());

        notifier.statusChanged(order("user@test.com"));

        verify(registry).pushToAdmins(eq("order-status-changed"), any());
    }

    @Test
    void aPlacedOrder_isPushedToTheAdminsOnly_onceItsTransactionCommitted() {
        TransactionSynchronizationManager.initSynchronization();
        try {
            notifier.orderPlaced(order("user@test.com"));
            verifyNoInteractions(registry);

            TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }

        verify(registry).pushToAdmins(eq("order-placed"), any());
        verifyNoMoreInteractions(registry);
    }

    @Test
    void pushFailure_isSwallowed() {
        doThrow(new IllegalStateException("emitter gone")).when(registry).pushToUser(anyString(), any());

        assertThatCode(() -> notifier.statusChanged(order("user@test.com"))).doesNotThrowAnyException();
    }

    private static Order order(String userEmail) {
        return Order.restore(7L, userEmail, null, OrderStatus.CONFIRMED, BigDecimal.TEN, null,
                "Item", 1, BigDecimal.TEN, List.of(new OrderItem(1L, "Item", 1, BigDecimal.TEN, BigDecimal.TEN)));
    }
}
