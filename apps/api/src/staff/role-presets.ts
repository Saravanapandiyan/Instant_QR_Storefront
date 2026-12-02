/**
 * Page and action permissions for each staff role.
 * Keep in step with ROLE_PRESET_PERMISSIONS in packages/shared-types.
 */
export const STAFF_ROLES = ['MANAGER', 'CASHIER', 'KITCHEN', 'CUSTOM'] as const;
export type StaffRoleName = (typeof STAFF_ROLES)[number];

const PRESETS: Record<StaffRoleName, Record<string, any>> = {
  MANAGER: {
    pages: {
      overview: true,
      orders: true,
      kds: true,
      tv: true,
      analytics: true,
      branches: true,
      menu: true,
      staff: false,
      billing: false,
      payments: false,
    },
    orders: { view: true, accept: true, collectCash: true, cancel: true },
    menu: { view: true, create: true, edit: true, delete: true, toggleStock: true },
    branches: { view: true, create: true, edit: true, delete: false, manageTables: true },
    overview: { view: true, viewFinancials: true },
    payments: { view: true, manage: false },
    staff: { view: true, manage: false },
  },
  CASHIER: {
    pages: {
      overview: false,
      orders: true,
      kds: false,
      tv: false,
      analytics: false,
      branches: false,
      menu: false,
      staff: false,
      billing: false,
      payments: false,
    },
    orders: { view: true, accept: true, collectCash: true, cancel: false },
    menu: { view: true, create: false, edit: false, delete: false, toggleStock: true },
    branches: { view: true, create: false, edit: false, delete: false, manageTables: false },
    overview: { view: true, viewFinancials: false },
    payments: { view: false, manage: false },
    staff: { view: false, manage: false },
  },
  KITCHEN: {
    pages: {
      overview: false,
      orders: false,
      kds: true,
      tv: false,
      analytics: false,
      branches: false,
      menu: false,
      staff: false,
      billing: false,
      payments: false,
    },
    orders: { view: true, accept: true, collectCash: false, cancel: false },
    menu: { view: true, create: false, edit: false, delete: false, toggleStock: true },
    branches: { view: false, create: false, edit: false, delete: false, manageTables: false },
    overview: { view: false, viewFinancials: false },
    payments: { view: false, manage: false },
    staff: { view: false, manage: false },
  },
  CUSTOM: {
    pages: {
      overview: false,
      orders: true,
      kds: true,
      tv: false,
      analytics: false,
      branches: false,
      menu: false,
      staff: false,
      billing: false,
      payments: false,
    },
    orders: { view: true, accept: true, collectCash: false, cancel: false },
    menu: { view: true, create: false, edit: false, delete: false, toggleStock: false },
    branches: { view: true, create: false, edit: false, delete: false, manageTables: false },
    overview: { view: true, viewFinancials: false },
    payments: { view: false, manage: false },
    staff: { view: false, manage: false },
  },
};

/** A fresh copy of the permissions for a role; unknown roles get the safest (custom) set */
export function permissionsForRole(role?: string): Record<string, any> {
  const preset = PRESETS[(role as StaffRoleName) || 'CUSTOM'] || PRESETS.CUSTOM;
  return JSON.parse(JSON.stringify(preset));
}
