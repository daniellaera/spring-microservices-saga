# 19. Dashboard figures are aggregated by the services that own the data

Date: 2026-12-26

## Status

Accepted

## Context

The admin dashboard shows revenue, orders, the confirmation rate and the average order, each against the previous
period, the flow of the saga with its compensations and durations, and what needs a person. The data is in two
databases: orders and amounts in orderdb, the saga's events in auditdb ([ADR 11](0011-append-only-financial-audit-trail.md),
[ADR 18](0018-saga-timeline-correlation-id.md)). Neither has all of it.

- order-service knows an order's status and amount, but not that its stock was reserved, or its payment refunded.
- audit-trail-service knows each step and when it happened, but amounts only inside payloads, and nothing of an
  order whose audit event was lost.

The gateway gives a call 1 s before its circuit breaker answers instead.

## Decision

**Each service aggregates what it owns, on request, in SQL, and the browser puts the answers side by side.** No query
crosses databases, no service calls another for a figure, and there is no reporting database.

- `GET /orders/stats?from&to&zone` (order-service): the figures of the period and of the one before, a zero-filled
  series, the top products, and the orders stuck in PENDING for more than 5 minutes.
- `GET /audit/stats?from&to` (audit-trail-service): the number of **distinct orders** that reached each step and took
  each branch, the median and 95th percentile from placed to finished, and the incidents nothing retries.

Both are queries behind an inbound port like any other ([ADR 15](0015-hexagonal-architecture.md)), and ADMIN only at the
gateway ([ADR 4](0004-rbac-at-the-gateway.md)).

**One definition for each figure:**

| Figure | Definition |
|---|---|
| Revenue | the total of CONFIRMED orders |
| Confirmation rate | CONFIRMED / (CONFIRMED + CANCELLED); PENDING is not counted |
| Average order | revenue / CONFIRMED orders |
| An order's period | the one it was **placed** in, whenever it finished |
| Previous period | the same calendar days moved back; for Today, yesterday up to the same time |
| No previous orders | no percentage, rather than one from zero |

**Days are the viewer's days.** `zone` is an IANA name. java.time computes the boundaries of the buckets, so a
daylight-saving day has 23 or 25 hours, and PostgreSQL counts between them.

**Missing data is said, not guessed.** Before 2026-10-25 a STOCK_DEDUCTED event names no order. An order that was paid,
or whose stock was released, had its stock reserved; for the rest the answer says how many there are and from when the data
is complete. An old order without an amount counts as 0 and is reported.

**The interface has a loading, an empty and an error state per block.** One service down leaves the other's figures.

## Consequences

- The two sources can differ by the orders of the last second, or by a lost audit event (ADR 11). The page names its blocks
  after their source, sales and saga, and does not reconcile them.
- With 200,000 orders and 990,000 events every query stays under 200 ms in the database: V8 adds three indexes to
  `orders`, `audit_events` needs none. They read the whole period on each request, so the cost grows with it. Beyond some
  millions of orders the answer is a table of daily totals **in the owning service**, behind the same endpoint.
- Live events never change a figure in the browser. They make it ask again ([ADR 20](0020-admin-order-stream.md)), so there
  is one implementation of each figure, the SQL one.
- Alternatives not taken: a reporting service fed by Kafka would hold both halves in one database, but is one more service
  and a second copy of the numbers to keep right; Grafana already has technical metrics, but counters restart, know no
  time zone, and cannot be compared with an order.
