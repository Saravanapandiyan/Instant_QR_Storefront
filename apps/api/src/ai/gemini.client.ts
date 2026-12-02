import { BadRequestException, Logger } from '@nestjs/common';

const TEXT_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-flash-latest',
];

const logger = new Logger('Gemini');

export function getGeminiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new BadRequestException('GEMINI_API_KEY is not configured in backend environment');
  }
  return key;
}

/** Call Gemini generateContent with automatic model fallback */
export async function callGemini(payload: any, timeoutMs = 25000): Promise<any> {
  const apiKey = getGeminiKey();
  let lastError: any = null;

  for (const model of TEXT_MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );

      const data: any = await response.json();

      if (response.ok && data?.candidates?.[0]?.content?.parts?.length) {
        return data;
      }

      // If high demand (503), rate limit (429), or model error, log and try next model
      logger.warn(
        `Gemini model ${model} returned ${response.status}: ${JSON.stringify(data?.error || data)}`,
      );
      lastError = data?.error?.message || `Model ${model} returned ${response.status}`;
    } catch (err: any) {
      logger.warn(`Gemini model ${model} network error: ${err.message}`);
      lastError = err.message;
    }
  }

  throw new Error(lastError || 'All Gemini models unavailable');
}
