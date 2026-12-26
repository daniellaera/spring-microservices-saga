package com.daniellaera.orderservice.adapter.out.notification;

import lombok.extern.slf4j.Slf4j;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;

/**
 * One browser's open stream. Events wait in a short queue that a virtual thread of its own writes to the socket, in
 * order: a client that reads slowly, or not at all, holds up its own thread and nobody else. One that falls a whole
 * queue behind is disconnected; the browser reconnects and reloads what it missed.
 */
@Slf4j
class SseConnection {

    static final int QUEUE_CAPACITY = 64;

    private final SseEmitter emitter;
    private final Runnable onEnd;
    private final BlockingQueue<SseMessage> queue = new ArrayBlockingQueue<>(QUEUE_CAPACITY);
    private final Thread writer;

    /** onEnd runs once the connection is over, whoever ended it; it may run more than once. */
    SseConnection(SseEmitter emitter, Runnable onEnd) {
        this.emitter = emitter;
        this.onEnd = onEnd;
        this.writer = Thread.ofVirtual().name("sse-writer").unstarted(this::writeUntilClosed);
        emitter.onCompletion(this::ended);
        emitter.onTimeout(this::ended);
        emitter.onError(e -> ended());
    }

    void start() {
        writer.start();
    }

    /** Never waits. False when the client is too far behind to take another message. */
    boolean offer(SseMessage message) {
        return queue.offer(message);
    }

    /** Never waits either: complete() blocks while a write to a stuck client is in progress. */
    void close() {
        ended();
        Thread.ofVirtual().name("sse-closer").start(() -> {
            try {
                emitter.complete();
            } catch (Exception e) {
                log.debug("=== SSE: closing a connection failed: {}", e.getMessage());
            }
        });
    }

    private void writeUntilClosed() {
        try {
            while (!Thread.currentThread().isInterrupted()) {
                emitter.send(queue.take().toEvent());
            }
        } catch (InterruptedException e) {
            // closed
        } catch (Exception e) {
            log.debug("=== SSE: client gone: {}", e.getMessage());
        } finally {
            onEnd.run();
        }
    }

    private void ended() {
        writer.interrupt();
        onEnd.run();
    }
}
