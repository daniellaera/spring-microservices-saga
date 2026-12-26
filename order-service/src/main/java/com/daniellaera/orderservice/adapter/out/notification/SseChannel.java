package com.daniellaera.orderservice.adapter.out.notification;

import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * The open connections of one stream, by user. A user may have several (tabs, a phone), up to a maximum: the oldest
 * makes room for a new one, because a browser that vanished without closing can hold its place for minutes.
 */
class SseChannel {

    private final int maxConnectionsPerUser;
    // immutable lists, replaced atomically: a push iterates over one while connections come and go
    private final ConcurrentMap<String, List<SseConnection>> connections = new ConcurrentHashMap<>();

    SseChannel(int maxConnectionsPerUser) {
        this.maxConnectionsPerUser = maxConnectionsPerUser;
    }

    void open(String userEmail, SseEmitter emitter) {
        SseConnection[] opened = new SseConnection[1];
        opened[0] = new SseConnection(emitter, () -> remove(userEmail, opened[0]));

        List<SseConnection> replaced = new ArrayList<>();
        connections.compute(userEmail, (user, open) -> {
            List<SseConnection> updated = new ArrayList<>(open == null ? List.of() : open);
            while (updated.size() >= maxConnectionsPerUser) {
                replaced.add(updated.removeFirst());
            }
            updated.add(opened[0]);
            return List.copyOf(updated);
        });
        replaced.forEach(SseConnection::close);
        // the response headers leave with the first write: without one, the browser would wait for the next event to
        // know that it is connected
        opened[0].offer(SseMessage.HEARTBEAT);
        opened[0].start();
    }

    void sendTo(String userEmail, SseMessage message) {
        for (SseConnection connection : connections.getOrDefault(userEmail, List.of())) {
            if (!connection.offer(message)) {
                connection.close();
            }
        }
    }

    void sendToAll(SseMessage message) {
        connections.keySet().forEach(userEmail -> sendTo(userEmail, message));
    }

    void closeAll() {
        connections.values().forEach(open -> open.forEach(SseConnection::close));
    }

    int size() {
        return connections.values().stream().mapToInt(List::size).sum();
    }

    private void remove(String userEmail, SseConnection connection) {
        connections.computeIfPresent(userEmail, (user, open) -> {
            List<SseConnection> remaining = open.stream().filter(c -> c != connection).toList();
            return remaining.isEmpty() ? null : remaining;
        });
    }
}
