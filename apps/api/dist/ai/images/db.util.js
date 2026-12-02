"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TX_OPTIONS = void 0;
exports.advisoryLock = advisoryLock;
async function advisoryLock(tx, name) {
    await tx.$executeRaw `SELECT pg_advisory_xact_lock(hashtext(${name}))`;
}
exports.TX_OPTIONS = { maxWait: 15000, timeout: 30000 };
//# sourceMappingURL=db.util.js.map