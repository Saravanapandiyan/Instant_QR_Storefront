"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GeminiImageProvider = void 0;
exports.toProviderError = toProviderError;
const gemini_batch_client_1 = require("../gemini-batch.client");
const provider_types_1 = require("./provider.types");
function toProviderError(err, credentials = {}) {
    if (err instanceof provider_types_1.ProviderError)
        return err;
    const message = (0, provider_types_1.redact)(String(err?.message || 'Gemini request failed'), credentials);
    if (!(err instanceof gemini_batch_client_1.GeminiApiError)) {
        return new provider_types_1.ProviderError(message, 'temporary', { billable: 'unknown' });
    }
    const status = err.status;
    const details = { code: status ? String(status) : undefined };
    if (err.timedOut)
        return new provider_types_1.ProviderError(message, 'timeout', { billable: 'unknown' });
    if (err.noImage)
        return new provider_types_1.ProviderError(message, 'invalid_image', { billable: 'yes' });
    if (status === 401 || status === 403 || /api key/i.test(message)) {
        return new provider_types_1.ProviderError(message, 'auth', details);
    }
    if (status === 429) {
        return new provider_types_1.ProviderError(message, /quota|billing/i.test(message) ? 'quota' : 'rate_limit', details);
    }
    if (status === 400 || status === 404 || (!status && err.permanent)) {
        return new provider_types_1.ProviderError(message, 'config', details);
    }
    return new provider_types_1.ProviderError(message, 'temporary', { ...details, billable: 'unknown' });
}
class GeminiImageProvider {
    client;
    id = 'gemini';
    label = 'Google Gemini';
    maxBatchSize = 30;
    credentialFields = [
        {
            key: 'apiKey',
            label: 'API key',
            help: 'Create it in Google AI Studio. Image generation also needs billing enabled.',
            secret: true,
            pattern: /^[\w.-]{20,200}$/,
            env: 'GEMINI_API_KEY',
        },
    ];
    optionFields = [
        {
            key: 'mode',
            label: 'Delivery speed',
            help: 'batch: cheaper, can take up to 24 hours. immediate: within seconds, costs more.',
            group: 'quality',
            type: 'select',
            choices: ['batch', 'immediate'],
        },
        {
            key: 'aspectRatio',
            label: 'Picture shape',
            help: '3:2 matches the dish cards. 1:1 is square and gets cropped.',
            group: 'quality',
            type: 'select',
            choices: ['3:2', '1:1'],
        },
        {
            key: 'batchUsdPerImage',
            label: 'Price per image, batch (USD)',
            help: 'Taken from the Google price list.',
            group: 'price',
            type: 'number',
            min: 0,
            max: 10,
        },
        {
            key: 'immediateUsdPerImage',
            label: 'Price per image, immediate (USD)',
            help: 'Taken from the Google price list.',
            group: 'price',
            type: 'number',
            min: 0,
            max: 10,
        },
    ];
    models = [
        { id: 'gemini-3.1-flash-lite-image', label: 'Gemini 3.1 Flash Lite Image' },
        { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1' },
        { id: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash Image (ends 15 Mar 2027)' },
    ];
    modelPattern = /^gemini-[a-z0-9.-]+$/;
    validationNote = 'Checks the key and model without generating an image. It does not prove billing is enabled.';
    constructor(client) {
        this.client = client;
    }
    defaults() {
        return {
            enabled: false,
            model: 'gemini-3.1-flash-lite-image',
            concurrency: 2,
            requestsPerMinute: 60,
            dailyLimit: 0,
            monthlyLimit: 0,
            monthlyCostLimitUsd: 0,
            maxRetries: 2,
            timeoutSeconds: 60,
            options: {
                mode: 'batch',
                aspectRatio: '3:2',
                batchUsdPerImage: 0.0168,
                immediateUsdPerImage: 0.0336,
            },
            credentials: {},
        };
    }
    mode(settings) {
        return settings.options.mode === 'immediate' ? 'sync' : 'batch';
    }
    estimateCostUsd({ options }, mode) {
        return Number(mode === 'batch' ? options.batchUsdPerImage : options.immediateUsdPerImage);
    }
    async run(context, action) {
        const key = context.credentials.apiKey;
        if (!key)
            throw new provider_types_1.ProviderError('Gemini API key is required', 'config');
        try {
            return await action(key);
        }
        catch (err) {
            throw toProviderError(err, context.credentials);
        }
    }
    validate(context) {
        return this.run(context, (key) => this.client.checkModel(key, context.model));
    }
    generate(request, context) {
        return this.run(context, async (key) => ({
            data: await this.client.generateNow(key, context.model, request.prompt, String(context.options.aspectRatio), context.timeoutMs),
        }));
    }
    submit(reference, requests, context) {
        return this.run(context, (key) => this.client.submit(key, context.model, reference, requests, String(context.options.aspectRatio)));
    }
    find(reference, context) {
        return this.run(context, (key) => this.client.findByDisplayName(key, reference));
    }
    poll(handle, keys, context) {
        return this.run(context, async (key) => {
            const status = await this.client.getStatus(key, handle, keys);
            return {
                state: status.state,
                error: status.error,
                results: status.results.map((r) => ({
                    key: r.key,
                    data: r.data,
                    error: r.data
                        ? undefined
                        : new provider_types_1.ProviderError(r.error || 'No image returned', 'rejected', { billable: 'unknown' }),
                })),
            };
        });
    }
}
exports.GeminiImageProvider = GeminiImageProvider;
//# sourceMappingURL=gemini.provider.js.map