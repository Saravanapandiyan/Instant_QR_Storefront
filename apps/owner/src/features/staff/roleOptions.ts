export interface RoleOption {
  id: 'CASHIER' | 'KITCHEN' | 'MANAGER' | 'CUSTOM';
  label: string;
  /** What this person can open after signing in */
  sees: string;
}

export const ROLE_OPTIONS: RoleOption[] = [
  { id: 'CASHIER', label: 'Cashier', sees: 'Only the Live Orders page: accept orders and collect cash.' },
  { id: 'KITCHEN', label: 'Chef', sees: 'Only the Kitchen screen: see and prepare orders.' },
  { id: 'MANAGER', label: 'Manager', sees: 'Live Orders, Kitchen, Analytics, Branches and Menu.' },
  { id: 'CUSTOM', label: 'Custom', sees: 'Live Orders and Kitchen to start with. Choose the pages yourself below.' },
];
