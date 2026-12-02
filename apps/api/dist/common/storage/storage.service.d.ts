import "multer";
export declare class StorageService {
    private readonly uploadDir;
    constructor();
    uploadFile(file: Express.Multer.File, folder?: string): Promise<string>;
    saveDishImage(buffer: Buffer): Promise<string>;
    persistDishImageUrl(imageUrl: string): Promise<string>;
    writeAtomic(relative: string, data: Buffer): Promise<string>;
    fileExists(relative: string): Promise<boolean>;
    readStored(relative: string): Promise<Buffer>;
    private resolveStored;
    deleteFile(storedPath: string): Promise<boolean>;
}
