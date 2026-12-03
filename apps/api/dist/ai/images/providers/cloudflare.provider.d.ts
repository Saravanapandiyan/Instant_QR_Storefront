import { GenerateRequest, GeneratedImage, ImageProvider, ProviderContext, ProviderError, ProviderSettings } from './provider.types';
export declare function msUntilNextUtcMidnight(now?: Date): number;
export declare function classifyCloudflareError(status: number, code: number | undefined, message: string, now?: Date): ProviderError;
export declare class CloudflareImageProvider implements ImageProvider {
    readonly id = "cloudflare";
    readonly label = "Cloudflare Workers AI";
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
        type: "number";
        min: number;
        max: number;
    } | {
        key: string;
        label: string;
        help: string;
        group: "price";
        type: "number";
        min: number;
        max: number;
    })[];
    readonly models: {
        id: string;
        label: string;
    }[];
    readonly modelPattern: RegExp;
    readonly validationNote = "Generates one small test image (uses a few neurons).";
    defaults(): ProviderSettings;
    mode(): "sync";
    estimateCostUsd({ options }: ProviderSettings): number;
    validate(context: ProviderContext): Promise<void>;
    generate(request: GenerateRequest, context: ProviderContext): Promise<GeneratedImage>;
}
