Feature: Order saga across order, inventory and payment
  An order is confirmed only when inventory can reserve every item and the payment succeeds.
  Otherwise it is cancelled, and any stock reserved for it is given back exactly once.

  Scenario: An order paid with an accepted card is confirmed
    Given a product "Keyboard" with 10 in stock
    When the customer orders 2 "Keyboard" paid with an accepted card
    Then the order is CONFIRMED
    And "Keyboard" has 8 in stock
    And one SUCCESS payment transaction exists for the order

  Scenario: An order for more than the stock is cancelled
    Given a product "Monitor" with 1 in stock
    When the customer orders 2 "Monitor" paid with an accepted card
    Then the order is CANCELLED
    And "Monitor" still has 1 in stock
    And one FAILED payment transaction exists for the order
    And no stock is restored for "Monitor"

  Scenario: A declined payment cancels the order and gives the stock back
    Given a product "Headset" with 10 in stock
    When the customer orders 3 "Headset" paid with a declined card
    Then the order is CANCELLED
    And "Headset" has 10 in stock
    And stock is restored exactly once for "Headset"

  Scenario: A duplicate payment failure does not give the stock back twice
    Given a product "Webcam" with 10 in stock
    And the customer orders 3 "Webcam" paid with a declined card
    And the order is CANCELLED
    And "Webcam" has 10 in stock
    When the payment failure of the order is delivered again
    Then "Webcam" still has 10 in stock
    And stock is restored exactly once for "Webcam"

  Scenario: A multi-item order with one item short is cancelled without touching stock
    Given a product "Laptop" with 5 in stock
    And a product "Dock" with 1 in stock
    When the customer orders 2 "Laptop" and 2 "Dock" paid with an accepted card
    Then the order is CANCELLED
    And "Laptop" still has 5 in stock
    And "Dock" still has 1 in stock

  Scenario: A confirmed order leaves its trail on the audit topic
    Given a product "Speaker" with 10 in stock
    When the customer orders 2 "Speaker" paid with an accepted card
    Then the order is CONFIRMED
    And the audit trail of the order shows, in order:
      | event             | service           |
      | ORDER_CREATED     | order-service     |
      | STOCK_DEDUCTED    | inventory-service |
      | PAYMENT_SUCCEEDED | payment-service   |
      | ORDER_CONFIRMED   | order-service     |
    And the saga timeline of the order shows:
      | step | event             | service           |
      | 1    | ORDER_CREATED     | order-service     |
      | 2    | STOCK_DEDUCTED    | inventory-service |
      | 3    | PAYMENT_SUCCEEDED | payment-service   |
      | 4    | ORDER_CONFIRMED   | order-service     |

  # Steps with the same number happen concurrently: order-service and inventory-service both react to the payment
  # result, and payment-service audits the failure and the refund asynchronously
  Scenario: A declined payment's saga timeline shows the compensation
    Given a product "Tripod" with 10 in stock
    When the customer orders 3 "Tripod" paid with a declined card
    Then the order is CANCELLED
    And the saga timeline of the order shows:
      | step | event           | service           |
      | 1    | ORDER_CREATED   | order-service     |
      | 2    | STOCK_DEDUCTED  | inventory-service |
      | 3    | PAYMENT_FAILED  | payment-service   |
      | 4    | STOCK_RESTORED  | inventory-service |
      | 4    | ORDER_CANCELLED | order-service     |

  Scenario: A paid order inventory rejects has the refund in its saga timeline
    Given a product "Router" with 1 in stock
    When the customer orders 2 "Router" paid with an accepted card
    Then the order is CANCELLED
    And the saga timeline of the order shows:
      | step | event            | service         |
      | 1    | ORDER_CREATED    | order-service   |
      | 2    | PAYMENT_FAILED   | payment-service |
      | 2    | PAYMENT_REFUNDED | payment-service |
      | 3    | ORDER_CANCELLED  | order-service   |

  Scenario: An order without a payment intent is not confirmed for free
    Given a product "Keyboard" with 10 in stock
    When the customer orders 2 "Keyboard" without a payment intent
    Then the order is CANCELLED
    And "Keyboard" has 10 in stock
    And one FAILED payment transaction exists for the order

  Scenario: A payment intent for a different amount does not pay for the order
    Given a product "Keyboard" priced 25.00 with 10 in stock
    And an accepted card payment intent for 1.00
    When the customer orders 2 "Keyboard" paid with that intent
    Then the order is CANCELLED
    And "Keyboard" has 10 in stock

  Scenario: A redelivered inventory result is not paid twice
    Given a product "Keyboard" with 10 in stock
    And the customer orders 2 "Keyboard" paid with an accepted card
    And the order is CONFIRMED
    When the inventory result of the order is delivered again
    Then one SUCCESS payment transaction exists for the order
    And PAYMENT_SUCCEEDED is audited exactly once for the order
    And ORDER_CONFIRMED is audited exactly once for the order

  Scenario: An order for an unknown product is cancelled
    Given the shop does not sell "Hoverboard"
    When the customer orders 1 "Hoverboard" paid with an accepted card
    Then the order is CANCELLED
    And one FAILED payment transaction exists for the order

  Scenario: The product list shows the stock left by an order
    Given a product "Lamp" with 10 in stock
    And the product list shows "Lamp" with 10 in stock
    When the customer orders 2 "Lamp" paid with an accepted card
    Then the order is CONFIRMED
    And the product list shows "Lamp" with 8 in stock

  Scenario: Inventory rejects a paid order, the payment is refunded
    Given a product "Keyboard" with 1 in stock
    When the customer orders 2 "Keyboard" paid with an accepted card
    Then the order is CANCELLED
    And "Keyboard" still has 1 in stock
    And the payment of the order is refunded once
    And PAYMENT_REFUNDED is audited exactly once for the order

  Scenario: A reused intent is not refunded
    Given a product "Keyboard" with 10 in stock
    And the customer orders 2 "Keyboard" paid with an accepted card
    And the order is CONFIRMED
    When the customer orders 1 "Keyboard" paid with the same intent
    Then the order is CANCELLED
    And the payment intent is never refunded
    And the first order is still CONFIRMED
    And "Keyboard" has 8 in stock

  Scenario: An order at the shop's own price is confirmed
    Given a product "iPhone" priced 999.99 with 10 in stock
    When the customer orders 2 "iPhone" for 999.99 each paid with an accepted card
    Then the order is CONFIRMED
    And "iPhone" has 8 in stock
    And one SUCCESS payment transaction exists for the order
    And the payment intent is never refunded

  Scenario: An order with a tampered price is cancelled and refunded
    Given a product "iPhone" priced 999.99 with 10 in stock
    When the customer orders 1 "iPhone" for 0.01 each paid with an accepted card
    Then the order is CANCELLED
    And "iPhone" still has 10 in stock
    And the payment of the order is refunded once
    And one FAILED payment transaction exists for the order
    And the customer is told the order was cancelled because of PRICE_MISMATCH
    And the saga timeline of the order shows:
      | step | event            | service         |
      | 1    | ORDER_CREATED    | order-service   |
      | 2    | PAYMENT_FAILED   | payment-service |
      | 2    | PAYMENT_REFUNDED | payment-service |
      | 3    | ORDER_CANCELLED  | order-service   |
    And the saga timeline gives PRICE_MISMATCH as the reason of the cancellation

  Scenario: One tampered price among correct ones cancels the whole order
    Given a product "Case" priced 19.99 with 10 in stock
    And a product "iPhone" priced 999.99 with 10 in stock
    When the customer orders 1 "Case" and 1 "iPhone" for 1.00 each paid with an accepted card
    Then the order is CANCELLED
    And "Case" still has 10 in stock
    And "iPhone" still has 10 in stock
    And the payment of the order is refunded once

  Scenario: A price changed after the page was loaded refunds the customer, who then sees the new price
    Given a product "Lamp" priced 25.00 with 10 in stock
    And the product list shows "Lamp" priced 25.00
    When the shop changes the price of "Lamp" to 30.00
    And the customer orders 1 "Lamp" for 25.00 each paid with an accepted card
    Then the order is CANCELLED
    And "Lamp" still has 10 in stock
    And the payment of the order is refunded once
    And the customer is told the order was cancelled because of PRICE_MISMATCH
    And the product list shows "Lamp" priced 30.00

  Scenario: The same product on two lines is cancelled and refunded, not left pending
    Given a product "Lamp" with 10 in stock
    When the customer orders 1 "Lamp" and 1 "Lamp" paid with an accepted card
    Then the order is CANCELLED
    And "Lamp" still has 10 in stock
    And the payment of the order is refunded once
    And the customer is told the order was cancelled because of DUPLICATE_PRODUCT
