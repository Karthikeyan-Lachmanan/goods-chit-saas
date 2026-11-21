/**
 * Permission catalog. Code checks permissions, never role names (spec 5.3).
 * Synced into the `permissions` table at startup; roles reference these rows.
 * Later phases add their own keys here.
 */
export const PERMISSIONS = {
  'customer.view': 'View customers',
  'customer.create': 'Add customers',
  'customer.update': 'Edit, suspend or reactivate customers',
  'customer.approve': 'Approve customer registrations',
  'plan.view': 'View chit plans',
  'plan.create': 'Create chit plans',
  'plan.update': 'Update and version chit plans',
  // Shown under "Customers" in the console: a customer's plan, EMIs and delivery.
  'subscription.create': "Add customers to a chit plan",
  'subscription.view': "View customers' plans and EMIs",
  'subscription.approve': 'Approve plan sign-ups',
  'subscription.amend': 'Cancel, close early (partially completed) or reopen plans',
  'payment.view': 'View payments',
  'payment.record': 'Record payments',
  'payment.verify': 'Verify payments',
  'payment.reject': 'Reject payments',
  'payment.reverse': 'Reverse verified payments',
  'fulfilment.manage': 'Mark goods delivered (and undo)',
  'tenant.settings.view': 'View tenant settings',
  'tenant.settings.update': 'Update tenant settings',
  'staff.view': 'View staff and roles',
  'staff.manage': 'Manage staff, roles and permissions',
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;
export const ALL_PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

export function isPermissionKey(k: string): k is PermissionKey {
  return Object.prototype.hasOwnProperty.call(PERMISSIONS, k);
}

export const TENANT_ADMIN_ROLE = 'Tenant Admin';
export const STAFF_ROLE = 'Staff';

/** Roles provisioned for every new tenant. Tenants can edit (non-admin) role permissions or add roles. */
export const DEFAULT_ROLES: { name: string; description: string; permissions: PermissionKey[] }[] = [
  { name: TENANT_ADMIN_ROLE, description: 'Full access to the tenant', permissions: ALL_PERMISSION_KEYS },
  {
    name: STAFF_ROLE,
    description: 'Maintains the customer list, records payments and marks goods delivered',
    permissions: [
      'customer.view', 'customer.create', 'customer.update',
      'plan.view', 'subscription.view', 'subscription.create',
      'payment.view', 'payment.record', 'fulfilment.manage',
    ],
  },
];
