-- Why an order was cancelled, when inventory-service said so (PRICE_MISMATCH, INSUFFICIENT_STOCK, ...; ADR 21). NULL for
-- an order that was not cancelled, that failed on its payment, or from before this column. Additive: the previous image
-- runs on this schema.
ALTER TABLE orders ADD COLUMN cancellation_reason VARCHAR(255);
