"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProviderError = void 0;
exports.isBatchProvider = isBatchProvider;
exports.redact = redact;
class ProviderError extends Error {
    kind;
    details;
    constructor(message, kind, details = {}) {
        super(message);
        this.kind = kind;
        this.details = details;
    }
    get providerWide() {
        return this.kind === 'auth' || this.kind === 'config' || this.kind === 'quota';
    }
    get billable() {
        return this.details.billable ?? 'no';
    }
}
exports.ProviderError = ProviderError;
function isBatchProvider(provider) {
    return 'submit' in provider && 'poll' in provider;
}
function redact(text, credentials = {}) {
    let safe = text;
    for (const value of Object.values(credentials)) {
        if (value && value.length >= 8)
            safe = safe.split(value).join('[hidden]');
    }
    return safe
        .replace(/([?&]key=)[^&\s"]+/gi, '$1[hidden]')
        .replace(/(Bearer\s+)[\w.-]+/gi, '$1[hidden]')
        .slice(0, 500);
}
//# sourceMappingURL=provider.types.js.map