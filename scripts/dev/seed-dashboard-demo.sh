#!/bin/bash
# Fills the local databases with about 60 days of demo orders and their audit events, for the admin dashboard.
#
#   ./scripts/dev/seed-dashboard-demo.sh            seed, or seed again
#   ./scripts/dev/seed-dashboard-demo.sh --clean    remove the demo orders and events
#
# Needs the containers of docker-compose.local.yml, and the services started once (they create the tables).
#
# - Local only: it refuses any database host but localhost and logs in with the local compose file's password.
# - Repeatable: demo orders have the ids 10001 to 11999, and a run replaces them. Other orders are left alone. If one of
#   them has such an id, it stops without changing anything.
# - Deterministic: the same day and time give the same rows. The "random" numbers are hashes of the order number.
# - Quiet: it writes to orders, order_items, audit_events and product, never to the outbox or to Kafka, so no service
#   reacts and no email leaves. The four products it adds stay after --clean.
set -euo pipefail

DB_HOST=${DB_HOST:-localhost}
DB_PORT=${DB_PORT:-5432}
DB_USER=${DB_USER:-testuser}
export PGPASSWORD=${DB_PASSWORD:-testpass}
# the moment the data ends; set it to get the same rows on another day
NOW=${SEED_NOW:-$(date -u +%Y-%m-%dT%H:%M:%S)}

case "$DB_HOST" in
  localhost | 127.0.0.1 | ::1) ;;
  *)
    echo "Refused: this script writes demo data and only accepts localhost, not '$DB_HOST'." >&2
    exit 1
    ;;
esac
if ! [[ "$NOW" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$ && "$DB_PORT" =~ ^[0-9]+$ ]]; then
  echo "SEED_NOW must look like 2026-01-31T12:00:00 (UTC) and DB_PORT must be a number." >&2
  exit 1
fi

# psql when it is installed, else the one of the PostgreSQL image, through the same published port
if command -v psql >/dev/null; then
  run_psql() { psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$@"; }
else
  # "localhost" is only this machine if the Docker daemon is
  endpoint=${DOCKER_HOST:-$(docker context inspect -f '{{.Endpoints.docker.Host}}')}
  if [[ "$endpoint" != unix://* ]]; then
    echo "Refused: Docker runs on another host ($endpoint)." >&2
    exit 1
  fi
  run_psql() {
    docker run --rm -i -e PGPASSWORD --add-host=host.docker.internal:host-gateway postgres:17-alpine \
      psql -h host.docker.internal -p "$DB_PORT" -U "$DB_USER" "$@"
  }
fi
in_db() { run_psql -d "$1" -v ON_ERROR_STOP=1 -v now="$NOW" --single-transaction -qAt "${@:2}"; }

remove_orders() {
  cat <<'SQL'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM orders WHERE id BETWEEN 10001 AND 11999
             AND (user_email NOT LIKE '%@example.com' OR coalesce(payment_intent_id, 'pi_demo_') NOT LIKE 'pi_demo_%')) THEN
    RAISE EXCEPTION 'Orders 10001 to 11999 are not all demo orders: nothing was changed';
  END IF;
END $$;
DELETE FROM order_items WHERE order_id BETWEEN 10001 AND 11999;
DELETE FROM orders WHERE id BETWEEN 10001 AND 11999;
SQL
}

# audit events have no use for ip_address today, so it can mark the demo ones
remove_events() {
  echo "DELETE FROM audit_events WHERE ip_address = 'demo-seed';"
}

# The same orders in both databases: each runs this first
demo_orders() {
  cat <<'SQL'
SET client_min_messages = warning;
-- a number from 0 to 1 that depends only on its arguments
CREATE FUNCTION pg_temp.r(n bigint, salt text) RETURNS double precision IMMUTABLE LANGUAGE sql AS
  $$ SELECT ('x' || substr(md5(salt || ':' || n), 1, 8))::bit(32)::bigint / 4294967296.0 $$;

CREATE TEMP TABLE demo_product (name text, price numeric(10, 2), weight double precision);
INSERT INTO demo_product VALUES ('iPhone 17', 999.99, 5), ('AirPods Pro', 249.99, 6), ('MacBook Pro', 1299.99, 2.2),
  ('iPad Pro', 799.99, 2.5), ('Apple Watch', 429.99, 2.8), ('Magic Keyboard', 199.99, 2), ('Studio Display', 1599.99, 0.7);

-- 60 days that end today: slow growth, quiet weekends, busy evenings. Day 41 had a problem with payments.
CREATE TEMP TABLE demo_order AS
WITH day AS (
  SELECT d, date_trunc('day', :'now'::timestamp) - (59 - d) * interval '1 day' AS starts FROM generate_series(0, 59) d
), placed AS (
  SELECT d, starts + interval '6 hours'
              + interval '17 hours' * (pg_temp.r(d * 1000 + k, 'hour1') + pg_temp.r(d * 1000 + k, 'hour2')) / 2 AS at
  FROM day, generate_series(1, 60) k
  WHERE k <= (9 + 0.28 * d) * (0.8 + 0.4 * pg_temp.r(d, 'day'))
             * CASE WHEN extract(isodow FROM starts) >= 6 THEN 0.6 ELSE 1 END
), numbered AS (
  SELECT row_number() OVER (ORDER BY at) AS n, d, date_trunc('milliseconds', at) AS placed_at
  FROM placed WHERE at < :'now'::timestamp - interval '3 hours'
)
SELECT n, 10000 + n AS id, d, placed_at, n <= 40 AS before_items, n <= 6 AS before_amounts, d < 20 AS before_correlation,
       'pi_demo_' || lpad((10000 + n)::text, 6, '0') AS intent,
       (ARRAY['emma.keller', 'luca.rossi', 'sofia.martin', 'noah.weber', 'mia.schmid', 'liam.dubois', 'lea.meier',
              'leo.bianchi', 'anna.fischer', 'paul.moreau', 'nina.huber', 'tom.baker', 'julia.novak', 'marco.conti',
              'sara.lindberg', 'david.brunner', 'elena.garcia', 'jonas.frei', 'clara.petit', 'max.vogel'])
         [1 + floor(20 * power(pg_temp.r(n, 'customer'), 1.4))::int] || '@example.com' AS email,
       CASE WHEN pg_temp.r(n, 'outcome') < 0.025 THEN 'rejected'
            WHEN pg_temp.r(n, 'outcome') < CASE WHEN d = 41 THEN 0.45 ELSE 0.065 END THEN 'declined'
            WHEN pg_temp.r(n, 'outcome') > 0.99 THEN 'wrong amount'
            ELSE 'confirmed' END AS outcome,
       -- seconds until each step; one order in 25 waits for a slow Stripe
       0.15 + 0.5 * pg_temp.r(n, 'reserve') AS reserved_after,
       0.9 + 1.6 * pg_temp.r(n, 'pay') + CASE WHEN pg_temp.r(n, 'slow') < 0.04 THEN 5 + 35 * pg_temp.r(n, 'slower') ELSE 0 END
         AS paid_after
FROM numbered;

-- the order that is stuck: its payment result could not be processed
INSERT INTO demo_order
SELECT max(n) + 1, max(id) + 1, 59, date_trunc('milliseconds', :'now'::timestamp - interval '2 hours'), false, false, false,
       'pi_demo_' || lpad((max(id) + 1)::text, 6, '0'), 'emma.keller@example.com', 'stuck', 0.4, 80
FROM demo_order;

-- one to three different products per order, the popular ones more often
CREATE TEMP TABLE demo_item AS
SELECT id, n, position, name AS product_name, price,
       CASE WHEN pg_temp.r(n * 10 + position, 'quantity') < 0.84 THEN 1
            WHEN pg_temp.r(n * 10 + position, 'quantity') < 0.96 THEN 2 ELSE 3 END AS quantity
FROM (SELECT o.id, o.n, o.before_items, p.name, p.price,
             row_number() OVER (PARTITION BY o.id ORDER BY power(pg_temp.r(o.n, p.name), 1 / p.weight) DESC) AS position
      FROM demo_order o CROSS JOIN demo_product p) ranked
WHERE position <= CASE WHEN before_items OR pg_temp.r(n, 'items') < 0.72 THEN 1 WHEN pg_temp.r(n, 'items') < 0.94 THEN 2 ELSE 3 END;

CREATE TEMP TABLE demo_total AS SELECT id, sum(price * quantity) AS total FROM demo_item GROUP BY id;
SQL
}

insert_orders() {
  cat <<'SQL'
INSERT INTO orders (id, product_name, quantity, price, total_amount, status, user_email, payment_intent_id, created_at)
SELECT o.id, i.product_name, i.quantity, CASE WHEN NOT before_amounts THEN i.price END,
       CASE WHEN NOT before_amounts THEN total END,
       CASE outcome WHEN 'confirmed' THEN 'CONFIRMED' WHEN 'stuck' THEN 'PENDING' ELSE 'CANCELLED' END,
       email, CASE WHEN NOT before_items THEN intent END, placed_at
FROM demo_order o JOIN demo_item i ON i.id = o.id AND i.position = 1 JOIN demo_total t ON t.id = o.id;

INSERT INTO order_items (order_id, product_name, quantity, price, total_amount)
SELECT i.id, product_name, quantity, price, price * quantity
FROM demo_item i JOIN demo_order o USING (id) WHERE NOT before_items ORDER BY i.id, position;

-- the shop's next order comes after the demo ones
SELECT setval('orders_id_seq', greatest(11999, (SELECT last_value FROM orders_id_seq))) \g /dev/null
SELECT count(*) || ' orders from ' || min(created_at)::date || ' to ' || max(created_at)::date || ', '
       || count(*) FILTER (WHERE status = 'CONFIRMED') || ' confirmed, ' || count(*) FILTER (WHERE status = 'CANCELLED')
       || ' cancelled, ' || count(*) FILTER (WHERE status = 'PENDING') || ' pending'
FROM orders WHERE id BETWEEN 10001 AND 11999;
SQL
}

# What the services would have recorded, step by step. product_ids is a JSON object from inventorydb: name to id.
insert_events() {
  cat <<'SQL'
CREATE TEMP TABLE demo_event AS
WITH o AS (SELECT * FROM demo_order JOIN demo_total USING (id)),
item AS (SELECT o.*, i.position, i.product_name, i.quantity, i.price, :'product_ids'::json ->> i.product_name AS product_id
         FROM o JOIN demo_item i USING (id)),
item_json AS (SELECT id, json_agg(json_build_object('productName', product_name, 'quantity', quantity, 'price', price,
                                                    'totalAmount', price * quantity) ORDER BY position) AS items,
                     min(product_name) FILTER (WHERE position = 1) AS product_name FROM item GROUP BY id)
SELECT id, 1 AS step, -4.0 AS after, 'PAYMENT_INITIATED' AS type, 'PAYMENT' AS entity, intent AS entity_id, 'payment-service' AS service,
       json_build_object('amount', (total * 100)::bigint, 'currency', 'eur', 'productName', product_name)::text AS payload
FROM o JOIN item_json USING (id) WHERE NOT before_items
UNION ALL
SELECT id, 2, 0.02, 'ORDER_CREATED', 'ORDER', id::text, 'order-service',
       json_build_object('orderId', id, 'productName', product_name, 'totalAmount', total, 'userEmail', email,
                         'paymentIntentId', intent, 'items', items)::text
FROM o JOIN item_json USING (id)
UNION ALL
SELECT id, 3, reserved_after, 'STOCK_DEDUCTED', 'PRODUCT', product_id, 'inventory-service',
       json_build_object('productName', product_name, 'quantity', quantity, 'price', price, 'totalAmount', price * quantity)::text
FROM item WHERE outcome <> 'rejected'
UNION ALL
SELECT id, 4, paid_after, CASE outcome WHEN 'confirmed' THEN 'PAYMENT_SUCCEEDED' ELSE 'PAYMENT_FAILED' END, 'PAYMENT', id::text,
       'payment-service', json_build_object('orderId', id, 'status', CASE outcome WHEN 'confirmed' THEN 'SUCCESS' ELSE 'FAILED' END,
                                            'amount', total)::text
FROM o WHERE outcome <> 'stuck'
UNION ALL -- the money was captured, but the order cannot be delivered or was paid with another amount
SELECT id, 5, paid_after + 0.01, 'PAYMENT_REFUNDED', 'PAYMENT', id::text, 'payment-service',
       json_build_object('orderId', id, 'paymentIntentId', intent, 'refundId', 're_demo_' || id)::text
FROM o WHERE outcome IN ('rejected', 'wrong amount')
UNION ALL
SELECT id, 6, paid_after + 0.12, 'STOCK_RESTORED', 'PRODUCT', product_id, 'inventory-service',
       '{"id":"' || md5(id || product_name)::uuid || '","orderId":' || id || ',"productName":"' || product_name || '","quantity":' || quantity || '}'
FROM item WHERE outcome IN ('declined', 'wrong amount')
UNION ALL
SELECT id, 7, paid_after + 0.15, CASE outcome WHEN 'confirmed' THEN 'ORDER_CONFIRMED' ELSE 'ORDER_CANCELLED' END, 'ORDER', id::text,
       'order-service', json_build_object('orderId', id, 'status', CASE outcome WHEN 'confirmed' THEN 'SUCCESS' ELSE 'FAILED' END,
                                          'totalAmount', total, 'userEmail', email)::text
FROM o WHERE outcome <> 'stuck'
UNION ALL
SELECT id, 4, paid_after, 'PAYMENT_DEAD_LETTERED', 'PAYMENT', id::text, 'payment-service',
       json_build_object('orderId', id, 'error', 'Stripe did not answer after 5 attempts')::text
FROM o WHERE outcome = 'stuck';

INSERT INTO audit_events (event_type, user_email, entity_type, entity_id, payload, ip_address, service_name, created_at, correlation_id)
SELECT type, email, entity, entity_id, payload, 'demo-seed', service, placed_at + after * interval '1 second',
       CASE WHEN type <> 'PAYMENT_INITIATED' AND NOT before_correlation THEN id::text END
FROM demo_event JOIN demo_order USING (id) ORDER BY placed_at + after * interval '1 second', step, entity_id;
SELECT count(*) || ' audit events' FROM audit_events WHERE ip_address = 'demo-seed';
SQL
}

if [[ "${1:-}" == "--clean" ]]; then
  remove_orders | in_db orderdb
  remove_events | in_db auditdb
  echo "Demo orders and audit events removed."
  exit 0
elif [[ $# -gt 0 ]]; then
  echo "Usage: $0 [--clean]" >&2
  exit 1
fi

product_ids=$(in_db inventorydb <<'SQL'
INSERT INTO product (name, quantity, price)
VALUES ('AirPods Pro', 120, 249.99), ('Apple Watch', 45, 429.99), ('Magic Keyboard', 7, 199.99), ('Studio Display', 0, 1599.99)
ON CONFLICT (name) DO NOTHING;
SELECT json_object_agg(name, id::text ORDER BY name) FROM product;
SQL
)
{ remove_orders; demo_orders; insert_orders; } | in_db orderdb
{ remove_events; demo_orders; insert_events; } | in_db auditdb -v product_ids="$product_ids"
echo "The product list may take a few minutes to show the new products: the shop caches it."
