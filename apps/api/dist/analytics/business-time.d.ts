export declare const businessTimeZone: () => string;
export declare function zoneOffsetMinutes(instant: Date, timeZone: string): number;
export declare function localDateString(instant: Date, timeZone: string): string;
export declare function startOfLocalDay(date: string, timeZone: string): Date | null;
export declare function endOfLocalDayExclusive(date: string, timeZone: string): Date | null;
export declare const isPlainDate: (value: string) => boolean;
