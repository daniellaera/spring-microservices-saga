-- For the admin dashboard and the order lists: until now orders had only its primary key. Additive, so the previous
-- image runs on this schema. Measured with 200,000 orders; the plans are in the pull request.

-- the figures of a period, and every list newest first
CREATE INDEX idx_orders_created_at ON orders (created_at, id);

-- a customer's own orders (GET /orders/my), newest first
CREATE INDEX idx_orders_user_email ON orders (user_email, created_at, id);

-- orders stuck in PENDING: a handful among all the finished ones
CREATE INDEX idx_orders_pending ON orders (created_at, id) WHERE status = 'PENDING';
