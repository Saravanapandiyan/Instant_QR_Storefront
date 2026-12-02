/**
 * The only contract the generation core knows about. Provider-specific behaviour
 * (request formats, error codes, pricing) stays inside each adapter.
 */

export type ProviderId = string;

export type ErrorKind =
  | 'auth'
  | 'config'
  | 'quota'
  | 'rate_limit'
  | 'temporary'
  | 'timeout'
  | 'invalid_image'
  | 'rejected';

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly kind: ErrorKind,
    public readonly details: {
      /** Whether the provider may charge for this call. "unknown" after timeouts. */
      billable?: 'yes' | 'no' | 'unknown';
      retryAfterMs?: number;
      code?: string;
    } = {},
  ) {
    super(message);
  }

  /** Errors that affect every request to this provider, so retrying one is pointless */
  get providerWide(): boolean {
    return this.kind === 'auth' || this.kind === 'config' || this.kind === 'quota';
  }

  get billable(): 'yes' | 'no' | 'unknown' {
    return this.details.billable ?? 'no';
  }
}

export type Credentials = Record<string, string>;

/** Per-provider settings saved by the admin */
export interface ProviderSettings {
  enabled: boolean;
  model: string;
  concurrency: number;
  requestsPerMinute: number;
  dailyLimit: number; // 0 = unlimited
  monthlyLimit: number; // 0 = unlimited
  monthlyCostLimitUsd: number; // 0 = unlimited
  maxRetries: number;
  timeoutSeconds: number;
  /** Adapter-specific options, including prices */
  options: Record<string, string | number>;
  /** Encrypted secrets and plain identifiers, keyed by credential field */
  credentials: Record<string, string>;
}

export interface CredentialField {
  key: string;
  label: string;
  /** Plain-language explanation shown in the admin panel */
  help: string;
  secret: boolean;
  pattern: RegExp;
  /** Server environment variable used when nothing is saved */
  env?: string;
}

export interface OptionField {
  key: string;
  label: string;
  help: string;
  /** price: only affects cost estimates, shown apart from quality settings */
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
  readonly models: { id: string; label: string }[];
  readonly modelPattern: RegExp;
  defaults(): ProviderSettings;
  mode(settings: ProviderSettings): GenerationMode;
  /** Estimated cost of one image; providers report no confirmed cost */
  estimateCostUsd(settings: ProviderSettings, mode: GenerationMode): number;
  /** What "Test connection" does, shown to the admin */
  readonly validationNote: string;
  validate(context: ProviderContext): Promise<void>;
  generate(request: GenerateRequest, context: ProviderContext): Promise<GeneratedImage>;
}

export type BatchState = 'running' | 'succeeded' | 'failed' | 'cancelled' | 'expired';

export interface BatchPoll {
  state: BatchState;
  results: { key: string; data?: Buffer; error?: ProviderError }[];
  error?: string;
}

export interface BatchImageProvider extends ImageProvider {
  readonly maxBatchSize: number;
  submit(reference: string, requests: GenerateRequest[], context: ProviderContext): Promise<string>;
  /** Looks up a batch by our reference. null means it certainly does not exist. */
  find(reference: string, context: ProviderContext): Promise<string | null>;
  poll(handle: string, keys: string[], context: ProviderContext): Promise<BatchPoll>;
}

export function isBatchProvider(provider: ImageProvider): provider is BatchImageProvider {
  return 'submit' in provider && 'poll' in provider;
}

/** Removes secrets from any text that may be stored, logged or shown */
export function redact(text: string, credentials: Credentials = {}): string {
  let safe = text;
  for (const value of Object.values(credentials)) {
    if (value && value.length >= 8) safe = safe.split(value).join('[hidden]');
  }
  return safe
    .replace(/([?&]key=)[^&\s"]+/gi, '$1[hidden]')
    .replace(/(Bearer\s+)[\w.-]+/gi, '$1[hidden]')
    .slice(0, 500);
}
