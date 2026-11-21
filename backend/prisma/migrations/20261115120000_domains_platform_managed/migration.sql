-- Domain management moved to the Super Admin (platform) APIs. Tenants keep
-- read-only access via tenant.settings.view, so the tenant-level
-- "tenant.domains.manage" permission is retired from every role.
-- Runs as the schema owner, which is not subject to RLS.
DELETE FROM role_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE permission_key = 'tenant.domains.manage');

DELETE FROM permissions WHERE permission_key = 'tenant.domains.manage';
