"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var GeminiBatchClient_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GeminiBatchClient = exports.GeminiApiError = void 0;
const common_1 = require("@nestjs/common");
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
class GeminiApiError extends Error {
    permanent;
    status;
    timedOut;
    noImage;
    constructor(message, permanent, status, timedOut = false, noImage = false) {
        super(message);
        this.permanent = permanent;
        this.status = status;
        this.timedOut = timedOut;
        this.noImage = noImage;
    }
}
exports.GeminiApiError = GeminiApiError;
let GeminiBatchClient = GeminiBatchClient_1 = class GeminiBatchClient {
    logger = new common_1.Logger(GeminiBatchClient_1.name);
    async call(key, path, body, timeoutMs = 60000) {
        let res;
        try {
            res = await fetch(`${BASE}/${path}`, {
                method: body ? 'POST' : 'GET',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
                body: body ? JSON.stringify(body) : undefined,
                signal: AbortSignal.timeout(timeoutMs),
            });
        }
        catch (err) {
            const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
            throw new GeminiApiError(`Network error: ${err.message}`, false, undefined, timedOut);
        }
        const data = await res.json().catch(() => null);
        if (!res.ok) {
            const permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
            throw new GeminiApiError(data?.error?.message || `Gemini returned ${res.status}`, permanent, res.status);
        }
        return data;
    }
    requestBody(model, prompt, aspectRatio) {
        return {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
                responseModalities: ['IMAGE'],
                imageConfig: { aspectRatio, ...(model.startsWith('gemini-2.5') ? {} : { imageSize: '1K' }) },
            },
        };
    }
    async checkModel(key, model) {
        await this.call(key, `models/${model}`);
    }
    async generateNow(key, model, prompt, aspectRatio, timeoutMs = 60000) {
        const data = await this.call(key, `models/${model}:generateContent`, this.requestBody(model, prompt, aspectRatio), timeoutMs);
        const result = this.readImage(data);
        if (!result.data)
            throw new GeminiApiError(result.error, false, 200, false, true);
        return result.data;
    }
    async submit(key, model, displayName, prompts, aspectRatio) {
        const data = await this.call(key, `models/${model}:batchGenerateContent`, {
            batch: {
                display_name: displayName,
                input_config: {
                    requests: {
                        requests: prompts.map((p) => ({
                            request: this.requestBody(model, p.prompt, aspectRatio),
                            metadata: { key: p.key },
                        })),
                    },
                },
            },
        });
        const name = data?.name || data?.batch?.name;
        if (!name) {
            this.logger.error(`Unknown batch submit response: ${JSON.stringify(data).slice(0, 500)}`);
            throw new GeminiApiError('Gemini did not return a batch name', false);
        }
        return name;
    }
    async findByDisplayName(key, displayName) {
        let pageToken = '';
        for (let page = 0; page < 30; page++) {
            const data = await this.call(key, `batches?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
            const list = data?.operations || data?.batches || [];
            const match = list.find((b) => (b?.metadata?.displayName || b?.displayName) === displayName);
            if (match?.name)
                return match.name;
            pageToken = data?.nextPageToken || '';
            if (!pageToken)
                return null;
        }
        throw new GeminiApiError('Too many batches to search', false);
    }
    async getStatus(key, batchName, keys) {
        const data = await this.call(key, batchName, undefined, 120000);
        const rawState = String(data?.metadata?.state || data?.state || '');
        if (/FAILED$/.test(rawState)) {
            return { state: 'failed', results: [], error: data?.error?.message || 'Batch failed' };
        }
        if (/CANCELLED$/.test(rawState))
            return { state: 'cancelled', results: [] };
        if (/EXPIRED$/.test(rawState))
            return { state: 'expired', results: [] };
        if (data?.done && data?.error) {
            return { state: 'failed', results: [], error: data.error.message };
        }
        if (!/SUCCEEDED$/.test(rawState))
            return { state: 'running', results: [] };
        const container = [data?.response, data?.metadata?.output, data?.output, data?.dest]
            .map((c) => c?.inlinedResponses || c?.inlined_responses)
            .find(Boolean);
        const list = Array.isArray(container)
            ? container
            : container?.inlinedResponses || container?.inlined_responses;
        if (!list) {
            this.logger.error(`Unknown batch result shape: ${JSON.stringify(data).slice(0, 500)}`);
            return { state: 'failed', results: [], error: 'Batch results were in an unknown format' };
        }
        return {
            state: 'succeeded',
            results: list.map((entry, index) => {
                const key = entry?.metadata?.key ||
                    entry?.key ||
                    (list.length === keys.length ? keys[index] : `unknown-${index}`);
                if (entry?.error)
                    return { key, error: entry.error.message || 'Generation failed' };
                return { key, ...this.readImage(entry?.response || entry?.output) };
            }),
        };
    }
    readImage(response) {
        const parts = response?.candidates?.[0]?.content?.parts || [];
        const inline = parts.map((p) => p?.inlineData || p?.inline_data).find((d) => d?.data);
        if (inline)
            return { data: Buffer.from(inline.data, 'base64') };
        const reason = response?.promptFeedback?.blockReason ||
            response?.candidates?.[0]?.finishReason ||
            'no image returned';
        return { error: `No image generated (${reason})` };
    }
};
exports.GeminiBatchClient = GeminiBatchClient;
exports.GeminiBatchClient = GeminiBatchClient = GeminiBatchClient_1 = __decorate([
    (0, common_1.Injectable)()
], GeminiBatchClient);
//# sourceMappingURL=gemini-batch.client.js.map