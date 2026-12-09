"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.passwordVersion = passwordVersion;
exports.tokenMatchesPassword = tokenMatchesPassword;
const crypto_1 = require("crypto");
const secrets_1 = require("../config/secrets");
function passwordVersion(passwordHash) {
    return (0, crypto_1.createHmac)('sha256', (0, secrets_1.jwtSecret)()).update(passwordHash || '').digest('base64url').slice(0, 16);
}
function tokenMatchesPassword(pv, passwordHash) {
    if (pv === undefined || pv === null)
        return true;
    return typeof pv === 'string' && pv === passwordVersion(passwordHash);
}
//# sourceMappingURL=password-version.js.map