export declare const STAFF_ROLES: readonly ["MANAGER", "CASHIER", "KITCHEN", "CUSTOM"];
export type StaffRoleName = (typeof STAFF_ROLES)[number];
export declare function permissionsForRole(role?: string): Record<string, any>;
