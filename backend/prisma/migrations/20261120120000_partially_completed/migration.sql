-- A plan closed early by staff: the member stopped paying, the plan is settled
-- for what was paid and the remaining EMIs are waived. Goods can then be delivered.
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'PARTIALLY_COMPLETED' AFTER 'COMPLETED';
