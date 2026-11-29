import { PermissionCode, RoleCode, User } from '../../types/auth';
import { ProductionStation } from '../../types/order';
import { ROLE_PERMISSIONS } from './permission-rules';

export function can(user: User | null | undefined, permission: PermissionCode): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;

  // Direct permissions assigned to user
  if (user.permissions && user.permissions.includes(permission)) {
    return true;
  }

  // Fallback to role-based permission definitions
  const rolePermissions = ROLE_PERMISSIONS[user.role];
  if (rolePermissions && rolePermissions.includes(permission)) {
    return true;
  }

  return false;
}

export function hasRole(user: User | null | undefined, roles: RoleCode | RoleCode[]): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  const list = Array.isArray(roles) ? roles : [roles];
  return list.includes(user.role);
}

export function canAccessStation(user: User | null | undefined, station: ProductionStation): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN' || user.role === 'STORE_MANAGER') return true;

  switch (station) {
    case 'BARISTA':
      return can(user, 'barista:queue-read');
    case 'KITCHEN':
      return can(user, 'kitchen:queue-read');
    case 'BAKERY':
      return can(user, 'bakery:queue-read');
    default:
      return false;
  }
}

export function getDefaultWorkspaceForRole(role: RoleCode): string {
  switch (role) {
    case 'CASHIER':
      return 'pos';
    case 'BARISTA':
      return 'barista';
    case 'KITCHEN_STAFF':
      return 'kitchen';
    case 'BAKERY_STAFF':
      return 'bakery';
    case 'STORE_MANAGER':
    case 'AREA_MANAGER':
    case 'ADMIN':
    case 'SUPER_ADMIN':
      return 'production';
    case 'INVENTORY_STAFF':
      return 'inventory';
    case 'AUDITOR':
      return 'orders';
    case 'CUSTOMER_SUPPORT':
      return 'orders';
    default:
      return 'pos';
  }
}
