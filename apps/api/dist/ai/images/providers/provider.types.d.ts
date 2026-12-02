export type ProviderId = string;
export type ErrorKind = 'auth' | 'config' | 'quota' | 'rate_limit' | 'temporary' | 'timeout' | 'invalid_image' | 'rejected';
export declare class ProviderError extends Error {
    readonly kind: ErrorKind;
    readonly details: {
        billable?: 'yes' | 'no' | 'unknown';
        retryAfterMs?: number;
        code?: string;
    };
    constructor(message: string, kind: ErrorKind, details?: {
        billable?: 'yes' | 'no' | 'unknown';
        retryAfterMs?: number;
        code?: string;
    });
    get providerWide(): boolean;
    get billable(): 'yes' | 'no' | 'unknown';
}
export type Credentials = Record<string, string>;
export interface ProviderSettings {
    enabled: boolean;
    model: string;
    concurrency: number;
    requestsPerMinute: number;
    dailyLimit: number;
    monthlyLimit: number;
    monthlyCostLimitUsd: number;
    maxRetries: number;
    timeoutSeconds: number;
    options: Record<string, string | number>;
    credentials: Record<string, string>;
}
export interface CredentialField {
    key: string;
    label: string;
    help: string;
    secret: boolean;
    pattern: RegExp;
    env?: string;
}
export interface OptionField {
    key: string;
    label: string;
    help: string;
    group: 'quality' | 'price';
    type: 'number' | 'select';
    choices?: string[];
    min?: number;
    max?: number;
}
export interface ProviderContext {
    model: string;
    credentials: Credentials;
    options: ProviderSettings['options'];
    timeoutMs: number;
}
export interface GenerateRequest {
    key: string;
    prompt: string;
}
export interface GeneratedImage {
    data: Buffer;
    requestId?: string;
}
export type GenerationMode = 'sync' | 'batch';
export interface ImageProvider {
    readonly id: ProviderId;
    readonly label: string;
    readonly credentialFields: CredentialField[];
    readonly optionFields: OptionField[];
    readonly models: {
        id: string;
        label: string;
    }[];
    readonly modelPattern: RegExp;
    defaults(): ProviderSettings;
    mode(settings: ProviderSettings): GenerationMode;
    estimateCostUsd(settings: ProviderSettings, mode: GenerationMode): number;
    readonly validationNote: string;
    validate(context: ProviderContext): Promise<void>;
    generate(request: GenerateRequest, context: ProviderContext): Promise<GeneratedImage>;
}
export type BatchState = 'running' | 'succeeded' | 'failed' | 'cancelled' | 'expired';
export interface BatchPoll {
    state: BatchState;
    results: {
        key: string;
        data?: Buffer;
        error?: ProviderError;
    }[];
    error?: string;
}
export interface BatchImageProvider extends ImageProvider {
    readonly maxBatchSize: number;
    submit(reference: string, requests: GenerateRequest[], context: ProviderContext): Promise<string>;
    find(reference: string, context: ProviderContext): Promise<string | null>;
    poll(handle: string, keys: string[], context: ProviderContext): Promise<BatchPoll>;
}
export declare function isBatchProvider(provider: ImageProvider): provider is BatchImageProvider;
export declare function redact(text: string, credentials?: Credentials): string;
