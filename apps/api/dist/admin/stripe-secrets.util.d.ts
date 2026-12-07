export declare const STRIPE_SECRET_FIELDS: readonly ["testSecretKey", "testWebhookSecret", "liveSecretKey", "liveWebhookSecret"];
export type StripeSecretField = (typeof STRIPE_SECRET_FIELDS)[number];
export declare function isEncryptedSecret(stored: unknown): boolean;
export declare function sealSecret(plain: string | null | undefined): string;
export declare function openSecret(stored: unknown): string;
export declare function openStripeSecrets<T extends Record<string, any>>(config: T): T;
