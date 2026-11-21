-- Bring existing workspaces' built-in roles in line with the catalog
-- (permissions.catalog.ts). Only adds; never removes a tenant's own changes.
--   Accountant         + subscription.amend  (close plans early / reopen)
--   Fulfilment Manager + payment.view        (see what was paid before handing over goods)
INSERT INTO role_permissions (tenant_id, role_id, permission_id)
SELECT r.tenant_id, r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key = CASE r.role_name
  WHEN 'Accountant' THEN 'subscription.amend'
  WHEN 'Fulfilment Manager' THEN 'payment.view'
END
WHERE r.is_system
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Refresh built-in role descriptions the tenant has not changed.
UPDATE roles SET description = 'Verifies payments, settles plans closed early and views reports', updated_at = now()
  WHERE is_system AND role_name = 'Accountant' AND description = 'Verifies payments and views financial reports';
UPDATE roles SET description = 'Hands over goods and marks plans delivered', updated_at = now()
  WHERE is_system AND role_name = 'Fulfilment Manager' AND description = 'Manages goods fulfilment';
UPDATE roles SET description = 'Manages customer records, including suspending accounts', updated_at = now()
  WHERE is_system AND role_name = 'Customer Support' AND description = 'Manages customer records';
