export interface DishForVisual {
    key: string;
    name: string;
    englishName?: string;
    category?: string;
    description?: string;
}
export declare class DishVisualsService {
    private readonly logger;
    describe(dishes: DishForVisual[], timeoutMs?: number): Promise<Map<string, string>>;
}
