export declare const DISH_IMAGE_WIDTH = 480;
export declare const DISH_IMAGE_HEIGHT = 320;
export declare function resizeDishImage(input: Buffer): Promise<Buffer>;
export declare function validateGeneratedImage(input: Buffer): Promise<Buffer>;
export declare function isStockPhotoUrl(url: string): boolean;
export declare function isPrivateAddress(address: string): boolean;
export declare function downloadPublicImage(rawUrl: string): Promise<Buffer>;
