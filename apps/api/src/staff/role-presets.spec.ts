import { permissionsForRole, STAFF_ROLES } from './role-presets';

const pages = (role: string) => permissionsForRole(role).pages as Record<string, boolean>;
const open = (role: string) => Object.keys(pages(role)).filter((k) => pages(role)[k]);

describe('staff role presets', () => {
  it('Cashier sees only Live Orders', () => {
    expect(open('CASHIER')).toEqual(['orders']);
  });

  it('Chef sees only the Kitchen screen', () => {
    expect(open('KITCHEN')).toEqual(['kds']);
  });

  it('Manager does not manage staff, billing or payments', () => {
    expect(pages('MANAGER')).toMatchObject({ staff: false, billing: false, payments: false });
  });

  it('every role has a permission set, and unknown roles get the custom one', () => {
    for (const role of STAFF_ROLES) expect(permissionsForRole(role).orders).toBeDefined();
    expect(permissionsForRole('NOPE')).toEqual(permissionsForRole('CUSTOM'));
  });

  it('returns a copy that cannot change the preset', () => {
    permissionsForRole('CASHIER').pages.staff = true;
    expect(pages('CASHIER').staff).toBe(false);
  });
});
