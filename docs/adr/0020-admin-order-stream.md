# 20. A live stream of all orders for admins, and several connections per user

Date: 2026-12-26

## Status

Accepted. Extends [ADR 1](0001-sse-for-real-time-order-updates.md); the customers' stream and its messages are unchanged.

## Context

`GET /orders/stream` sends a customer the status changes of their own orders. The admin dashboard needs every order, and
the first stream had limits that a dashboard open all day would meet at once:

- one connection per user: a second tab closed the first, which reconnected and closed the second, forever;
- the message was written on the thread that consumes Kafka, so a browser that did not read could hold up the saga;
- nothing was sent on an idle connection, so a proxy could cut it, and neither side noticed a dead one.

## Decision

**`GET /orders/stream/all`, ADMIN only**, sends `order-placed` and `order-status-changed`: order id, status, customer,
amount, time. It uses the gateway's `order-stream` route, which has no time limit.

**`order-placed` is sent after the commit** (a transaction synchronization), so an order that was rolled back
never appears.

**A connection cannot hold up anything but itself.** Each one has a queue of 64 messages and a virtual thread that writes
them. A full queue closes the connection: the browser comes back and loads what it missed.

**At most 10 connections per user**, the oldest closed first. A comment opens each stream and is repeated every 25 s, so
a dead connection is found on both sides. The streams end before the web server stops.

**The browser treats an event as a hint.** It loads the figures and the list again, instead of adding up events. After an
interruption it does the same, because there is no replay of missed events. A tab hidden for a minute gives its
connection back and catches up when it is looked at: over HTTP/1.1 a browser opens about six connections to a host, for
all of its tabs.

## Consequences

- Nothing is stored for the stream and no `Last-Event-ID` is supported: correctness comes from the reload, the stream only
  makes it early. The status shown (Live, Reconnecting, Offline since) is the state of the connection, not of the data.
- The registry is in memory, so it knows the browsers of one instance. A second instance of order-service would need every
  event in both, for example with a Kafka consumer group per instance.
- The events contain customers' emails. The gateway's rule is what protects them, as for `GET /orders`.
- HTTP/2 in front of shop-ui would remove the limit of six connections; the page does not depend on it.
