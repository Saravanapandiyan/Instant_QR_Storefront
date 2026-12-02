export declare class ImageCreditDto {
    source: 'unsplash' | 'pexels';
    name: string;
    link: string;
    downloadLocation?: string;
}
export declare class MenuItemDto {
    name: string;
    nameEn?: string;
    descriptionEn?: string;
    price: number;
    description?: string;
    imageUrl?: string;
    imageCredit?: ImageCreditDto;
    generateImage?: boolean;
    allowDuplicate?: boolean;
}
export declare class MenuCategoryDto {
    name: string;
    nameEn?: string;
    items: MenuItemDto[];
}
export declare class QuickSetupDto {
    restaurantName: string;
    currency?: string;
    serviceType?: string;
    address?: string;
    latitude?: number;
    longitude?: number;
    orderRadiusMeters?: number;
    geofenceEnabled?: boolean;
    tablesCount?: number;
    staffName?: string;
    staffEmail?: string;
    staffPassword?: string;
    staffRole?: string;
    staffPin?: string;
    categories?: MenuCategoryDto[];
}
export declare class GenerateDescriptionDto {
    dishName: string;
    categoryName?: string;
}
export declare class SearchDishImageDto {
    dishName: string;
    categoryName?: string;
    refresh?: boolean;
}
export declare class BulkImportMenuDto {
    restaurantId: string;
    categories: MenuCategoryDto[];
}
export declare class QueueImagesDto {
    restaurantId: string;
    productIds: string[];
    idempotencyKey?: string;
}
export declare class RetryImagesDto {
    restaurantId: string;
}
export declare class TranslateMenuDto {
    restaurantId: string;
    targetLanguages: string[];
}
export declare class UpdateTranslationDto {
    langCode: string;
    name: string;
    description?: string;
}
