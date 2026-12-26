package com.daniellaera.orderservice.adapter.out.notification;

import org.springframework.http.MediaType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** An event with a name and a JSON payload, or a heartbeat: a comment, which keeps proxies from cutting a quiet stream. */
record SseMessage(String name, Object data) {

    static final SseMessage HEARTBEAT = new SseMessage(null, null);

    // an SseEventBuilder can be sent once: one per connection
    SseEmitter.SseEventBuilder toEvent() {
        return this == HEARTBEAT
                ? SseEmitter.event().comment("heartbeat")
                : SseEmitter.event().name(name).data(data, MediaType.APPLICATION_JSON);
    }
}
