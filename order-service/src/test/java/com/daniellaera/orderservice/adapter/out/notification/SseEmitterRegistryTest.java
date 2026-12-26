package com.daniellaera.orderservice.adapter.out.notification;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Duration;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.function.Supplier;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class SseEmitterRegistryTest {

    // Subclass that returns mock emitters whose send() throws after the first one (simulates dead connections)
    private SseEmitterRegistry registryWithDeadEmitters;
    private SseEmitterRegistry registry;

    @BeforeEach
    void setUp() {
        registry = new SseEmitterRegistry();

        registryWithDeadEmitters = new SseEmitterRegistry() {
            @Override
            protected SseEmitter createEmitter() {
                SseEmitter mock = mock(SseEmitter.class);
                try {
                    // the comment that opens the stream still goes through
                    doNothing().doThrow(new IOException("dead connection"))
                            .when(mock).send(any(SseEmitter.SseEventBuilder.class));
                } catch (IOException ignored) {}
                return mock;
            }
        };
    }

    @Test
    void register_addsEmitterForUser() {
        SseEmitter emitter = registry.register("user@test.com");

        assertThat(emitter).isNotNull();
        assertThat(registry.totalConnections()).isEqualTo(1);
    }

    @Test
    void register_keepsTheOtherConnectionsOfTheSameUser() {
        registry.register("user@test.com");
        registry.register("user@test.com");

        assertThat(registry.totalConnections()).isEqualTo(2);
    }

    @Test
    void register_beyondTheMaximum_closesTheOldestConnection() {
        List<SseEmitter> emitters = new CopyOnWriteArrayList<>();
        SseEmitterRegistry recording = registryOf(() -> {
            SseEmitter emitter = mock(SseEmitter.class);
            emitters.add(emitter);
            return emitter;
        });
        for (int i = 0; i < SseEmitterRegistry.MAX_CONNECTIONS_PER_USER + 1; i++) {
            recording.register("user@test.com");
        }

        assertThat(recording.totalConnections()).isEqualTo(SseEmitterRegistry.MAX_CONNECTIONS_PER_USER);
        verify(emitters.getFirst(), timeout(2000)).complete();
        verify(emitters.get(1), never()).complete();
    }

    @Test
    void adminsAndCustomers_haveSeparateStreams() {
        List<String> sent = new CopyOnWriteArrayList<>();
        SseEmitterRegistry recording = registryOf(() -> recordingEmitter(sent));
        recording.register("customer@test.com");
        recording.registerAdmin("admin@test.com");

        recording.pushToAdmins("order-placed", "for-admins");
        await().untilAsserted(() -> assertThat(sent).containsExactly("event:order-placed data:for-admins"));

        recording.pushToUser("admin@test.com", "admin's own order"); // no customer stream open
        recording.pushToAll("for-customers");
        await().untilAsserted(() -> assertThat(sent).containsExactly("event:order-placed data:for-admins",
                "event:order-update data:for-customers"));
    }

    @Test
    void closeAll_endsEveryStream_soThatTheServerCanStop() {
        List<SseEmitter> emitters = new CopyOnWriteArrayList<>();
        SseEmitterRegistry recording = registryOf(() -> {
            SseEmitter emitter = mock(SseEmitter.class);
            emitters.add(emitter);
            return emitter;
        });
        recording.register("customer@test.com");
        recording.registerAdmin("admin@test.com");

        recording.closeAll();

        assertThat(recording.totalConnections()).isZero();
        for (SseEmitter emitter : emitters) {
            verify(emitter, timeout(2000)).complete();
        }
    }

    @Test
    void heartbeat_isACommentToEveryConnection_andFindsTheDeadOnes() {
        List<String> sent = new CopyOnWriteArrayList<>();
        SseEmitterRegistry recording = registryOf(() -> recordingEmitter(sent));
        recording.register("customer@test.com");
        recording.registerAdmin("admin@test.com");
        recording.heartbeat();
        await().untilAsserted(() -> assertThat(sent).containsExactly(":heartbeat", ":heartbeat"));

        registryWithDeadEmitters.registerAdmin("admin@test.com");
        registryWithDeadEmitters.heartbeat();
        await().untilAsserted(() -> assertThat(registryWithDeadEmitters.totalConnections()).isZero());
    }

    // The client of the first connection accepted it and never reads: its send blocks, as a full socket does
    @Test
    void aClientThatDoesNotRead_blocksNeitherThePublisherNorTheOthers_andIsDisconnected() {
        CountDownLatch never = new CountDownLatch(1);
        List<String> sent = new CopyOnWriteArrayList<>();
        Iterator<SseEmitter> emitters = List.of(blockedEmitter(never), recordingEmitter(sent)).iterator();
        SseEmitterRegistry mixed = registryOf(emitters::next);
        mixed.registerAdmin("stuck@test.com");
        mixed.registerAdmin("reading@test.com");
        int events = SseConnection.QUEUE_CAPACITY + 10;

        assertTimeoutPreemptively(Duration.ofSeconds(5), () -> {
            for (int i = 0; i < events; i++) {
                int expected = i + 1;
                mixed.pushToAdmins("order-placed", "order " + i);
                await().pollInterval(Duration.ofMillis(1)).untilAsserted(() -> assertThat(sent).hasSize(expected));
            }
        });

        assertThat(sent.getLast()).isEqualTo("event:order-placed data:order " + (events - 1));
        await().untilAsserted(() -> assertThat(mixed.totalConnections()).isEqualTo(1));
        never.countDown();
    }

    @Test
    void totalConnections_returnsCorrectCountAcrossUsers() {
        registry.register("user1@test.com");
        registry.register("user1@test.com");
        registry.register("user2@test.com");

        assertThat(registry.totalConnections()).isEqualTo(3);
    }

    @Test
    void pushToUser_sendsToCorrectUserOnly() {
        registryWithDeadEmitters.register("user1@test.com");
        registryWithDeadEmitters.register("user2@test.com");
        assertThat(registryWithDeadEmitters.totalConnections()).isEqualTo(2);

        // Push to user1 — send() throws, so user1's emitter is removed.
        // user2's emitter is untouched.
        registryWithDeadEmitters.pushToUser("user1@test.com", "payload");

        await().untilAsserted(() -> assertThat(registryWithDeadEmitters.totalConnections()).isEqualTo(1));
    }

    @Test
    void deadEmitterRemovedAutomaticallyOnError() {
        registryWithDeadEmitters.register("user@test.com");
        assertThat(registryWithDeadEmitters.totalConnections()).isEqualTo(1);

        registryWithDeadEmitters.pushToUser("user@test.com", "payload");

        await().untilAsserted(() -> assertThat(registryWithDeadEmitters.totalConnections()).isEqualTo(0));
    }

    @Test
    void pushToAll_sendsToAllConnectedUsers() {
        registryWithDeadEmitters.register("user1@test.com");
        registryWithDeadEmitters.register("user2@test.com");
        assertThat(registryWithDeadEmitters.totalConnections()).isEqualTo(2);

        // All emitters fail on send — all get cleaned up.
        registryWithDeadEmitters.pushToAll("payload");

        await().untilAsserted(() -> assertThat(registryWithDeadEmitters.totalConnections()).isEqualTo(0));
    }

    private static SseEmitterRegistry registryOf(Supplier<SseEmitter> emitters) {
        return new SseEmitterRegistry() {
            @Override
            protected SseEmitter createEmitter() {
                return emitters.get();
            }
        };
    }

    // what a browser would receive after the comment that opens every stream, one entry per message
    private static SseEmitter recordingEmitter(List<String> sent) {
        return new SseEmitter() {
            private boolean opened;

            @Override
            public void send(SseEventBuilder builder) {
                if (!opened) {
                    opened = true;
                    return;
                }
                sent.add(builder.build().stream().map(part -> part.getData().toString()).collect(Collectors.joining())
                        .strip().replace("\n", " "));
            }
        };
    }

    private static SseEmitter blockedEmitter(CountDownLatch until) {
        return new SseEmitter() {
            @Override
            public void send(SseEventBuilder builder) throws IOException {
                try {
                    until.await();
                } catch (InterruptedException e) {
                    throw new IOException("closed", e);
                }
            }
        };
    }
}
