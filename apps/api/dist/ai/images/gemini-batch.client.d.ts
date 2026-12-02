export type BatchState = 'running' | 'succeeded' | 'failed' | 'cancelled' | 'expired';
export interface ImagePrompt {
    key: string;
    prompt: string;
}
export interface ImageResult {
    key: string;
    data?: Buffer;
    error?: string;
}
export interface BatchStatus {
    state: BatchState;
    results: ImageResult[];
    error?: string;
}
export declare class GeminiApiError extends Error {
    readonly permanent: boolean;
    readonly status?: number | undefined;
    readonly timedOut: boolean;
    readonly noImage: boolean;
    constructor(message: string, permanent: boolean, status?: number | undefined, timedOut?: boolean, noImage?: boolean);
}
export declare class GeminiBatchClient {
    private readonly logger;
    private call;
    private requestBody;
    checkModel(key: string, model: string): Promise<void>;
    generateNow(key: string, model: string, prompt: string, aspectRatio: string, timeoutMs?: number): Promise<Buffer>;
    submit(key: string, model: string, displayName: string, prompts: ImagePrompt[], aspectRatio: string): Promise<string>;
    findByDisplayName(key: string, displayName: string): Promise<string | null>;
    getStatus(key: string, batchName: string, keys: string[]): Promise<BatchStatus>;
    private readImage;
}
