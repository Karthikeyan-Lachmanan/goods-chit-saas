-- Built-in roles are now just "Tenant Admin" and "Staff" (see permissions.catalog.ts),
-- and the unused inventory / report / audit permissions are gone.

-- 1. Drop the unused permissions everywhere.
DELETE FROM role_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE permission_key IN ('inventory.manage', 'report.view', 'audit.view'));
DELETE FROM permissions WHERE permission_key IN ('inventory.manage', 'report.view', 'audit.view');

-- 2. A built-in "Staff" role in every workspace (an existing custom role of that name is kept as is).
INSERT INTO roles (tenant_id, role_name, description, is_system, updated_at)
SELECT t.id, 'Staff', 'Maintains the customer list, records payments and marks goods delivered', true, now()
FROM tenants t
ON CONFLICT (tenant_id, role_name) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_id)
SELECT r.tenant_id, r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN (
  'customer.view', 'customer.create', 'customer.update',
  'plan.view', 'subscription.view', 'subscription.create',
  'payment.view', 'payment.record', 'fulfilment.manage'
)
WHERE r.is_system AND r.role_name = 'Staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 3. Anyone on a retired built-in role moves to Staff, then those roles are removed.
UPDATE tenant_users tu
SET role_id = s.id
FROM roles old, roles s
WHERE tu.role_id = old.id
  AND old.is_system
  AND old.role_name IN ('Collection Staff', 'Accountant', 'Customer Support', 'Inventory Manager', 'Fulfilment Manager', 'Read-only Staff')
  AND s.tenant_id = old.tenant_id AND s.role_name = 'Staff';

DELETE FROM roles
WHERE is_system
  AND role_name IN ('Collection Staff', 'Accountant', 'Customer Support', 'Inventory Manager', 'Fulfilment Manager', 'Read-only Staff');
