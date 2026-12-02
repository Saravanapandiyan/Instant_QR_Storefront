"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getGeminiKey = getGeminiKey;
exports.callGemini = callGemini;
const common_1 = require("@nestjs/common");
const TEXT_MODELS = [
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-flash-latest',
];
const logger = new common_1.Logger('Gemini');
function getGeminiKey() {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
        throw new common_1.BadRequestException('GEMINI_API_KEY is not configured in backend environment');
    }
    return key;
}
async function callGemini(payload, timeoutMs = 25000) {
    const apiKey = getGeminiKey();
    let lastError = null;
    for (const model of TEXT_MODELS) {
        try {
            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(timeoutMs),
            });
            const data = await response.json();
            if (response.ok && data?.candidates?.[0]?.content?.parts?.length) {
                return data;
            }
            logger.warn(`Gemini model ${model} returned ${response.status}: ${JSON.stringify(data?.error || data)}`);
            lastError = data?.error?.message || `Model ${model} returned ${response.status}`;
        }
        catch (err) {
            logger.warn(`Gemini model ${model} network error: ${err.message}`);
            lastError = err.message;
        }
    }
    throw new Error(lastError || 'All Gemini models unavailable');
}
//# sourceMappingURL=gemini.client.js.map