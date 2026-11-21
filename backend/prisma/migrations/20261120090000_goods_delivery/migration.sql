-- Goods handed over to the member once a plan is completed.
ALTER TABLE subscriptions
  ADD COLUMN delivered_at TIMESTAMPTZ(6),
  ADD COLUMN delivered_by UUID,
  ADD COLUMN delivery_note VARCHAR(500);

-- "To deliver": completed plans whose goods have not been handed over yet.
CREATE INDEX subscriptions_to_deliver_idx ON subscriptions (tenant_id) WHERE status = 'COMPLETED' AND delivered_at IS NULL;
