-- Quick self sign-up: customers are identified by their mobile number; email is optional.
ALTER TABLE customers ALTER COLUMN email DROP NOT NULL;

-- One customer per mobile number per business. Compared on the last 10 digits, so
-- "+91 98765 43210" and "9876543210" are the same number. mobile_digits is
-- maintained by a BEFORE trigger, so it is set before this index is checked.
CREATE UNIQUE INDEX customers_tenant_mobile_key ON customers (tenant_id, right(mobile_digits, 10))
  WHERE mobile_digits IS NOT NULL AND mobile_digits <> '';

-- A customer holds at most one open chit plan at a time (any source).
CREATE UNIQUE INDEX subscriptions_one_open_plan ON subscriptions (tenant_id, customer_id)
  WHERE status IN ('PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DEFAULTED');
