export declare const PIN_PATTERN: RegExp;
export declare const isPinHash: (stored: string) => boolean;
export declare function hashPin(pin: string): Promise<string>;
export declare function checkPin(input: string, stored: string): Promise<boolean>;
