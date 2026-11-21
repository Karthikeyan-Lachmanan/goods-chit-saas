-- Allow a whole chit plan to be deleted when nobody has joined it.
--
-- Published / retired versions stay undeletable in normal operation. The only
-- exception is the plan-delete path, which marks its own transaction with
-- set_config('app.deleting_plan_id', <plan id>, true) (transaction-local, so it
-- can never leak to a pooled connection). Even then, a version that any
-- subscription or subscription terms snapshot references can never be deleted.
CREATE OR REPLACE FUNCTION guard_plan_version_delete() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'DRAFT' THEN
    RETURN OLD;
  END IF;
  IF current_setting('app.deleting_plan_id', true) IS DISTINCT FROM OLD.plan_id::text THEN
    RAISE EXCEPTION 'Plan version % is %; it cannot be deleted', OLD.version_number, OLD.status
      USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM subscriptions WHERE plan_version_id = OLD.id)
     OR EXISTS (SELECT 1 FROM subscription_terms WHERE plan_version_id = OLD.id) THEN
    RAISE EXCEPTION 'Plan version % has subscriptions; it cannot be deleted', OLD.version_number
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END $$;
