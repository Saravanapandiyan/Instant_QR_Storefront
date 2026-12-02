import { GeminiBatchClient } from '../gemini-batch.client';
import { ImageProvider, ProviderId } from './provider.types';
export declare class ProviderRegistry {
    private readonly providers;
    constructor(gemini: GeminiBatchClient);
    all(): ImageProvider[];
    get(id: ProviderId): ImageProvider | undefined;
    use(providers: ImageProvider[]): void;
}
