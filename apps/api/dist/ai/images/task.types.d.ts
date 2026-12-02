export declare const ACTIVE_TASKS: string[];
export declare const WAITING_FOR_PROVIDER: string[];
export declare const ACTIVE_JOBS: string[];
export declare function englishOf(translations: unknown): {
    name?: string;
    description?: string;
};
export declare function buildDishPrompt(name: string, category?: string, description?: string, english?: {
    name?: string;
    category?: string;
    description?: string;
}, visual?: string): string;
