import { Injectable } from '@nestjs/common';
import { GeminiBatchClient } from '../gemini-batch.client';
import { CloudflareImageProvider } from './cloudflare.provider';
import { GeminiImageProvider } from './gemini.provider';
import { ImageProvider, ProviderId } from './provider.types';

/** To add a provider, implement ImageProvider and list it here (default priority order) */
@Injectable()
export class ProviderRegistry {
  private readonly providers: ImageProvider[];

  constructor(gemini: GeminiBatchClient) {
    this.providers = [new CloudflareImageProvider(), new GeminiImageProvider(gemini)];
  }

  all(): ImageProvider[] {
    return this.providers;
  }

  get(id: ProviderId): ImageProvider | undefined {
    return this.providers.find((p) => p.id === id);
  }

  /** Replaces the adapters; used by tests */
  use(providers: ImageProvider[]): void {
    this.providers.splice(0, this.providers.length, ...providers);
  }
}
