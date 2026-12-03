"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CloudflareImageProvider = void 0;
exports.msUntilNextUtcMidnight = msUntilNextUtcMidnight;
exports.classifyCloudflareError = classifyCloudflareError;
const provider_types_1 = require("./provider.types");
const API = 'https://api.cloudflare.com/client/v4/accounts';
const MAX_PROMPT = 2048;
const SCHNELL = '@cf/black-forest-labs/flux-1-schnell';
const CONFIG_CODES = [5007, 3042, 5028, 5035, 3023, 5018, 3041, 5016];
function msUntilNextUtcMidnight(now = new Date()) {
    const next = new Date(now);
    next.setUTCHours(24, 0, 0, 0);
    return next.getTime() - now.getTime() + 2 * 60 * 1000;
}
function classifyCloudflareError(status, code, message, now = new Date()) {
    const details = { code: code === undefined ? String(status) : String(code) };
    const error = (kind, billable = 'no', retryAfterMs) => new provider_types_1.ProviderError(message, kind, { ...details, billable, retryAfterMs });
    if (/daily free allocation|neurons/i.test(message))
        return error('quota', 'no', msUntilNextUtcMidnight(now));
    if (code === 3036)
        return error('quota');
    if (code === 3040)
        return error('rate_limit');
    if (code === 3007 || code === 3008 || status === 408)
        return error('timeout', 'unknown');
    if (status === 401 || (status === 403 && !CONFIG_CODES.includes(code)))
        return error('auth');
    if (code !== undefined && CONFIG_CODES.includes(code))
        return error('config');
    if (status === 404 || status === 405 || status === 410)
        return error('config');
    if (status === 429)
        return error('rate_limit');
    if (status >= 500)
        return error('temporary', 'unknown');
    return error('rejected');
}
class CloudflareImageProvider {
    id = 'cloudflare';
    label = 'Cloudflare Workers AI';
    credentialFields = [
        {
            key: 'accountId',
            label: 'Account ID',
            help: 'In the Cloudflare dashboard, open Workers AI and copy the 32-character Account ID.',
            secret: false,
            pattern: /^[a-f0-9]{32}$/i,
            env: 'CLOUDFLARE_ACCOUNT_ID',
        },
        {
            key: 'apiToken',
            label: 'API token',
            help: 'Create it in Cloudflare with the Workers AI permission.',
            secret: true,
            pattern: /^[\w-]{20,200}$/,
            env: 'CLOUDFLARE_API_TOKEN',
        },
    ];
    optionFields = [
        {
            key: 'steps',
            label: 'Image quality (steps)',
            help: '1 to 8. Higher can look better but is slower and costs more. 4 is the usual choice.',
            group: 'quality',
            type: 'number',
            min: 1,
            max: 8,
        },
        {
            key: 'neuronsPerImageBase',
            label: 'Base units per image',
            help: 'Cloudflare bills in units called neurons. This is the fixed amount for one image.',
            group: 'price',
            type: 'number',
            min: 0,
            max: 100000,
        },
        {
            key: 'neuronsPerStep',
            label: 'Extra units per step',
            help: 'Neurons added for each quality step.',
            group: 'price',
            type: 'number',
            min: 0,
            max: 100000,
        },
        {
            key: 'usdPerThousandNeurons',
            label: 'Price of 1,000 units (USD)',
            help: 'Taken from the Cloudflare price list.',
            group: 'price',
            type: 'number',
            min: 0,
            max: 100,
        },
    ];
    models = [{ id: SCHNELL, label: 'FLUX.1 schnell' }];
    modelPattern = /^@cf\/black-forest-labs\/flux-1-schnell$/;
    validationNote = 'Generates one small test image (uses a few neurons).';
    defaults() {
        return {
            enabled: false,
            model: SCHNELL,
            concurrency: 3,
            requestsPerMinute: 60,
            dailyLimit: 0,
            monthlyLimit: 0,
            monthlyCostLimitUsd: 0,
            maxRetries: 2,
            timeoutSeconds: 60,
            options: { steps: 4, neuronsPerImageBase: 19.2, neuronsPerStep: 9.6, usdPerThousandNeurons: 0.011 },
            credentials: {},
        };
    }
    mode() {
        return 'sync';
    }
    estimateCostUsd({ options }) {
        const neurons = Number(options.neuronsPerImageBase) + Number(options.steps) * Number(options.neuronsPerStep);
        return (neurons * Number(options.usdPerThousandNeurons)) / 1000;
    }
    async validate(context) {
        await this.generate({ key: 'test', prompt: 'A plain white plate on a table' }, { ...context, options: { ...context.options, steps: 1 } });
    }
    async generate(request, context) {
        const { accountId, apiToken } = context.credentials;
        if (!accountId || !apiToken) {
            throw new provider_types_1.ProviderError('Cloudflare Account ID and API token are required', 'config');
        }
        if (!this.credentialFields[0].pattern.test(accountId)) {
            throw new provider_types_1.ProviderError('Cloudflare Account ID is not valid', 'config');
        }
        let res;
        let body;
        let bytes = null;
        try {
            res = await fetch(`${API}/${accountId}/ai/run/${context.model}`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: request.prompt.slice(0, MAX_PROMPT),
                    steps: Number(context.options.steps) || 4,
                }),
                signal: AbortSignal.timeout(context.timeoutMs),
            });
            if ((res.headers.get('content-type') || '').startsWith('image/')) {
                bytes = Buffer.from(await res.arrayBuffer());
            }
            else {
                body = await res.json().catch(() => null);
            }
        }
        catch (err) {
            const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
            throw new provider_types_1.ProviderError(timedOut ? 'Cloudflare request timed out' : `Network error: ${(0, provider_types_1.redact)(String(err?.message), context.credentials)}`, timedOut ? 'timeout' : 'temporary', { billable: 'unknown' });
        }
        if (!res.ok || body?.success === false) {
            const first = body?.errors?.[0];
            throw classifyCloudflareError(res.ok ? 400 : res.status, first?.code, (0, provider_types_1.redact)(String(first?.message || `Cloudflare returned ${res.status}`), context.credentials));
        }
        const base64 = body?.result?.image ?? body?.image;
        const data = bytes ?? (typeof base64 === 'string' && base64 ? Buffer.from(base64, 'base64') : null);
        if (!data?.length) {
            throw new provider_types_1.ProviderError('Cloudflare returned no image', 'invalid_image', { billable: 'yes' });
        }
        return { data, requestId: res.headers.get('cf-ray') || undefined };
    }
}
exports.CloudflareImageProvider = CloudflareImageProvider;
//# sourceMappingURL=cloudflare.provider.js.map