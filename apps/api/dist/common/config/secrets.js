"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isProduction = void 0;
exports.jwtSecret = jwtSecret;
exports.assertProductionSecrets = assertProductionSecrets;
const DEV_JWT_SECRET = 'instant-qr-dev-secret-key-change-in-production-2026';
const isProduction = () => process.env.NODE_ENV === 'production';
exports.isProduction = isProduction;
function jwtSecret() {
    const value = process.env.JWT_SECRET?.trim();
    if (value)
        return value;
    if ((0, exports.isProduction)())
        throw new Error('JWT_SECRET must be set in production');
    return DEV_JWT_SECRET;
}
function assertProductionSecrets() {
    if (!(0, exports.isProduction)())
        return;
    const missing = ['JWT_SECRET', 'DATABASE_URL'].filter((k) => !process.env[k]?.trim());
    if (missing.length)
        throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    if ((process.env.JWT_SECRET || '').length < 32) {
        throw new Error('JWT_SECRET must be at least 32 characters in production');
    }
}
//# sourceMappingURL=secrets.js.map