"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STAFF_ROLES = void 0;
exports.permissionsForRole = permissionsForRole;
exports.STAFF_ROLES = ['MANAGER', 'CASHIER', 'KITCHEN', 'CUSTOM'];
const PRESETS = {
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
function permissionsForRole(role) {
    const preset = PRESETS[role || 'CUSTOM'] || PRESETS.CUSTOM;
    return JSON.parse(JSON.stringify(preset));
}
//# sourceMappingURL=role-presets.js.map