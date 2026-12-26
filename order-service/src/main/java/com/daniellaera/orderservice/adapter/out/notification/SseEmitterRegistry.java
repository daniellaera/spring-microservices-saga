package com.daniellaera.orderservice.adapter.out.notification;

import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * The two live streams: each customer's own orders, and every order for the admins. Pushing only queues the event on
 * each connection, so neither the Kafka listener nor a request that places an order ever waits for a browser.
 */
@Component
@Slf4j
public class SseEmitterRegistry {

    static final int MAX_CONNECTIONS_PER_USER = 10;

    private final SseChannel customers = new SseChannel(MAX_CONNECTIONS_PER_USER);
    private final SseChannel admins = new SseChannel(MAX_CONNECTIONS_PER_USER);

    protected SseEmitter createEmitter() {
        return new SseEmitter(Long.MAX_VALUE);
    }

    /** The stream of the user's own orders. */
    public SseEmitter register(String userEmail) {
        return open(customers, userEmail);
    }

    /** The stream of everyone's orders. Only the gateway checks that the user is an ADMIN (ADR 4). */
    public SseEmitter registerAdmin(String userEmail) {
        return open(admins, userEmail);
    }

    public void pushToUser(String userEmail, Object data) {
        customers.sendTo(userEmail, new SseMessage("order-update", data));
    }

    public void pushToAll(Object data) {
        customers.sendToAll(new SseMessage("order-update", data));
    }

    public void pushToAdmins(String eventName, Object data) {
        admins.sendToAll(new SseMessage(eventName, data));
    }

    // Also how a connection whose browser vanished is found: writing to it fails
    @Scheduled(fixedRateString = "${order.stream.heartbeat:25s}", initialDelayString = "${order.stream.heartbeat:25s}")
    void heartbeat() {
        customers.sendToAll(SseMessage.HEARTBEAT);
        admins.sendToAll(SseMessage.HEARTBEAT);
    }

    // Before the web server stops: a graceful shutdown waits up to 30 s for open requests, and a stream never ends by
    // itself. The browsers reconnect.
    @EventListener(ContextClosedEvent.class)
    void closeAll() {
        customers.closeAll();
        admins.closeAll();
    }

    public int totalConnections() {
        return customers.size() + admins.size();
    }

    private SseEmitter open(SseChannel channel, String userEmail) {
        SseEmitter emitter = createEmitter();
        channel.open(userEmail, emitter);
        log.info("=== SSE: registered emitter, total: {}", totalConnections());
        return emitter;
    }
}
