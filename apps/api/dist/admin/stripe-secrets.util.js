"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STRIPE_SECRET_FIELDS = void 0;
exports.isEncryptedSecret = isEncryptedSecret;
exports.sealSecret = sealSecret;
exports.openSecret = openSecret;
exports.openStripeSecrets = openStripeSecrets;
const secret_util_1 = require("../common/crypto/secret.util");
const ENC_PREFIX = 'enc:v1:';
exports.STRIPE_SECRET_FIELDS = [
    'testSecretKey',
    'testWebhookSecret',
    'liveSecretKey',
    'liveWebhookSecret',
];
function isEncryptedSecret(stored) {
    return typeof stored === 'string' && stored.startsWith(ENC_PREFIX);
}
function sealSecret(plain) {
    const value = (plain || '').trim();
    if (!value)
        return '';
    return ENC_PREFIX + (0, secret_util_1.encryptSecret)(value);
}
function openSecret(stored) {
    if (typeof stored !== 'string' || !stored)
        return '';
    if (!isEncryptedSecret(stored))
        return stored;
    return (0, secret_util_1.decryptSecret)(stored.slice(ENC_PREFIX.length)) || '';
}
function openStripeSecrets(config) {
    const out = { ...config };
    for (const field of exports.STRIPE_SECRET_FIELDS)
        out[field] = openSecret(config[field]);
    return out;
}
//# sourceMappingURL=stripe-secrets.util.js.map