import { GeminiBatchClient } from '../gemini-batch.client';
import { BatchImageProvider, BatchPoll, GenerateRequest, GeneratedImage, GenerationMode, ProviderContext, ProviderError, ProviderSettings } from './provider.types';
export declare function toProviderError(err: unknown, credentials?: {}): ProviderError;
export declare class GeminiImageProvider implements BatchImageProvider {
    private readonly client;
    readonly id = "gemini";
    readonly label = "Google Gemini";
    readonly maxBatchSize = 30;
    readonly credentialFields: {
        key: string;
        label: string;
        help: string;
        secret: boolean;
        pattern: RegExp;
        env: string;
    }[];
    readonly optionFields: ({
        key: string;
        label: string;
        help: string;
        group: "quality";
        type: "select";
        choices: string[];
        min?: undefined;
        max?: undefined;
    } | {
        key: string;
        label: string;
        help: string;
        group: "price";
        type: "number";
        min: number;
        max: number;
        choices?: undefined;
    })[];
    readonly models: {
        id: string;
        label: string;
    }[];
    readonly modelPattern: RegExp;
    readonly validationNote = "Checks the key and model without generating an image. It does not prove billing is enabled.";
    constructor(client: GeminiBatchClient);
    defaults(): ProviderSettings;
    mode(settings: ProviderSettings): GenerationMode;
    estimateCostUsd({ options }: ProviderSettings, mode: GenerationMode): number;
    private run;
    validate(context: ProviderContext): Promise<void>;
    generate(request: GenerateRequest, context: ProviderContext): Promise<GeneratedImage>;
    submit(reference: string, requests: GenerateRequest[], context: ProviderContext): Promise<string>;
    find(reference: string, context: ProviderContext): Promise<string | null>;
    poll(handle: string, keys: string[], context: ProviderContext): Promise<BatchPoll>;
}
