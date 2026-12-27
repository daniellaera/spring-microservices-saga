# 21. The prices of an order are checked by inventory-service

Date: 2026-12-27

## Status

Accepted. Builds on [ADR 13](0013-choreographed-saga.md) and [ADR 17](0017-payment-compensation-by-refund.md).

## Context

The browser sends the amounts twice: to `POST /payments/create-intent`, what to charge, and to `POST /orders`, the price of
every line. payment-service checked that the two agree, and nobody compared either with the shop's prices: an iPhone could
be ordered, paid and confirmed for 0.01 €.

inventory-service owns the prices, and it is the first to see every order. order-service has no prices and calls no
other service.

## Decision

**inventory-service compares every order with its own prices, in the transaction that reserves the stock**, with the
products locked, so a price cannot change between the check and the reservation. `OrderPriceCheck` accepts an order when

- no product is on two lines,
- every quantity is at least 1,
- every line's price is the product's price, and the line's total is that price times the quantity,
- the order's total is the sum of its lines.

Amounts are compared by value (`20` is `20.00`) and never rounded (`999.994` is not `999.99`). A price above the
shop's is refused too: after a price cut, the customer gets the money back and not a bad deal.

**A refused order reserves nothing and takes the path that already existed**: REJECTED, payment FAILED, a captured payment
refunded ([ADR 17](0017-payment-compensation-by-refund.md)), order CANCELLED.

**payment-service keeps comparing the captured amount and currency with the order's total.** That total is the one inventory
checked, passed on in the inventory result. Together: paid = total = sum of the lines = the shop's prices.
`POST /payments/create-intent` stays free in its amount. It decides what is charged, not what it buys: an intent for another
amount pays for no order and is refunded.

**An intent whose money went back pays for nothing.** Stripe keeps reporting it as `succeeded` for its original amount, so
payment-service also reads its charge: refunded, in part or in full, or disputed, and the order fails. An answer about
another intent id than the one asked for does not count either.

**The reason goes with the result.** The events on `inventory-topic` and `payment-topic`, the ORDER_CANCELLED audit payload
and `GET /orders/{id}` (`cancellationReason`) have one new optional field, last, and left out when there is no reason.
Without one they are byte-identical to before; the existing contract fixtures did not change.

| Reason | When |
|---|---|
| `PRICE_MISMATCH` | a line's price is not the shop's |
| `TOTAL_MISMATCH` | a line's total, or the order's, does not add up |
| `PRICE_MISSING` | the event has no price or total, or the product has no price of its own |
| `INVALID_QUANTITY` | less than one piece, or no quantity |
| `DUPLICATE_PRODUCT` | the same product on two lines |
| `INSUFFICIENT_STOCK`, `UNKNOWN_PRODUCT`, `PRODUCT_BUSY` | as before, now with their name |

**An event without prices is rejected, never accepted** (`PRICE_MISSING`, with a WARN log): an old message, or a replay from
a dead-letter topic. The customer is refunded and can order again; filling in today's price would charge for something they
did not agree to, and letting it pass is the hole this record closes. An order whose stock is already reserved is still
skipped when it is delivered again, whatever its prices.

**A price changed between page load and payment is a normal case**, and looks the same as a tampered one: both are
`PRICE_MISMATCH`. The customer reads that the price had changed, that the payment is refunded in full, and that the products
show the current prices. For that to be true, a mismatch also evicts the product list cached in Redis for 10 minutes.

**`POST /orders` still answers 200 to a wrong price.** By then the payment is captured, so a 4xx would leave the money
without an order, and nothing to refund it. Only what no browser of ours sends is a 400: less than one piece, or no price
above zero.

## Consequences

- An order is confirmed only when exactly the shop's price was paid for it.
- During a price change, customers who loaded the page before are charged and refunded. Accepting the old price for a while
  would need a price history, which does not exist.
- The same product twice used to fail on the reservation's unique constraint until it was dead-lettered, with the order
  PENDING and paid. The cart merges its lines, so only a hand-made request is affected.
- An inventory result approved by the previous version (on the topic during the deploy, or replayed from
  `inventory-topic-dlt`) was never price-checked, and payment-service cannot tell. Compare its lines with the products
  before replaying one from before this change (`docs/maintenance/replay-dead-lettered-inventory-results.md`).
- **Deploy order:** none is needed for correctness, since an unknown or missing `reason` is ignored. inventory-service is
  the one that closes the hole. Flyway V9 (`orders.cancellation_reason`, nullable) runs with order-service, and the
  previous image runs on it.
- Verifying a payment takes one more call to Stripe, to read the charge.
- Known and not closed, in the BACKLOG: intents recorded before Flyway V4 of paymentdb, and two orders with one intent
  handled at the same moment, one of which is refunded.
- Not taken: prices in order-service (a copy that can be stale, or a synchronous call in a saga that has none), and
  create-intent computing the amount itself (payment-service would need the prices too, and the check at the reservation
  would still be needed, because the price can change after it).
