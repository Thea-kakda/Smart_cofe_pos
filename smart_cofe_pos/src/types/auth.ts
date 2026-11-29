import { SupportedLocale } from './locale';

export type RoleCode =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'AREA_MANAGER'
  | 'STORE_MANAGER'
  | 'CASHIER'
  | 'BARISTA'
  | 'KITCHEN_STAFF'
  | 'BAKERY_STAFF'
  | 'INVENTORY_STAFF'
  | 'CUSTOMER_SUPPORT'
  | 'AUDITOR';

export type PermissionCode =
  | 'pos:access'
  | 'pos:create-order'
  | 'pos:update-cart'
  | 'pos:apply-promotion'
  | 'pos:void-item'
  | 'pos:cancel-order'
  | 'pos:cash-payment'
  | 'pos:khqr-payment'
  | 'pos:card-payment'
  | 'pos:print-receipt'
  | 'order:read'
  | 'order:read-store'
  | 'order:confirm'
  | 'order:start-preparing'
  | 'order:mark-ready'
  | 'order:complete'
  | 'order:cancel'
  | 'barista:queue-read'
  | 'barista:start'
  | 'barista:complete'
  | 'kitchen:queue-read'
  | 'kitchen:start'
  | 'kitchen:complete'
  | 'bakery:queue-read'
  | 'bakery:start'
  | 'bakery:complete'
  | 'inventory:read'
  | 'inventory:stock-in'
  | 'inventory:adjust'
  | 'inventory:return'
  | 'inventory:damage'
  | 'product:read'
  | 'product:manage'
  | 'promotion:read'
  | 'promotion:apply'
  | 'promotion:manage'
  | 'staff:read'
  | 'staff:manage'
  | 'reports:read'
  | 'audit:read'
  | 'settings:read'
  | 'settings:update';

export interface StoreAssignment {
  storeId: string;
  storeCode: string;
  storeName: string;
  isPrimary: boolean;
}

export interface User {
  id: string;
  staffCode: string;
  username: string;
  name: string;
  role: RoleCode;
  permissions: PermissionCode[];
  assignedStores: StoreAssignment[];
  activeStoreId: string;
  preferredLocale?: SupportedLocale;
  avatarUrl?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
}

export interface StaffProfile {
  id: string;
  staffCode: string;
  name: string;
  role: RoleCode;
  email: string;
  phone?: string;
  preferredLocale: SupportedLocale;
  assignedStores: StoreAssignment[];
  permissions: PermissionCode[];
}
