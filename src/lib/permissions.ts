export type Role = "SUPER_ADMIN" | "ADMIN" | "WAITER" | "FIELD_MARKETER";

// Single source of truth for what each role may do. Always enforced on the server.
// SUPER_ADMIN is exclusively the platform owner: creates/manages subscriber accounts and their service type.
// ADMIN is a subscriber (shop/restaurant/produce owner) isolated to their own branch, with no ability to add users or switch services.
const PERMISSIONS = {
  "tables:use": ["ADMIN", "WAITER"],
  "orders:write": ["ADMIN", "WAITER"],
  "payments:create": ["ADMIN", "WAITER"],
  "tables:add": ["ADMIN", "WAITER"],
  "tables:manage": ["ADMIN"],
  "menu:manage": ["ADMIN"],
  "menu:edit": ["ADMIN"],
  "purchases:manage": ["ADMIN"],
  "invoices:read_all": ["ADMIN"],
  "invoices:void": ["ADMIN"],
  "reports:read": ["ADMIN"],
  "reports:export": ["ADMIN"],
  "logs:read": ["ADMIN"],
  "users:manage": ["SUPER_ADMIN"],
  "settings:manage": ["SUPER_ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/** Permissions an admin may grant to an individual user on top of their role. */
export const GRANTABLE: readonly Permission[] = ["menu:edit"];

export function userCan(user: { role: Role; grants: readonly string[] }, permission: Permission): boolean {
  return can(user.role, permission) || (GRANTABLE.includes(permission) && user.grants.includes(permission));
}
