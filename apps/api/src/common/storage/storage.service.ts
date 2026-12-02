import "multer";
import { Injectable, BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { downloadPublicImage, isStockPhotoUrl, resizeDishImage } from './dish-image.util';

@Injectable()
export class StorageService {
    // Base directory on disk for uploaded files
    private readonly uploadDir = path.resolve(process.cwd(), 'uploads');

    constructor() {
        // Ensure the root uploads folder exists
        if (!fs.existsSync(this.uploadDir)) {
            fs.mkdirSync(this.uploadDir, { recursive: true });
        }
    }

    // 1. Upload a file to a specific subfolder (e.g., 'products', 'banners')
    async uploadFile(file: Express.Multer.File, folder: string = 'products'): Promise<string> {
        if (!file) {
            throw new BadRequestException('No file provided');
        }

        // Allowed image types
        const allowedMimeTypes = [
            'image/jpeg',
            'image/png',
            'image/webp',
            'image/avif',
            'image/svg+xml',
            'image/x-icon',
            'image/vnd.microsoft.icon',
            'image/ico',
        ];
        if (!allowedMimeTypes.includes(file.mimetype)) {
            throw new BadRequestException('Only JPG, PNG, WebP, SVG, and ICO images are allowed');
        }

        // Max 5MB size limit
        const maxSize = 5 * 1024 * 1024;
        if (file.size > maxSize) {
            throw new BadRequestException('Image size cannot exceed 5MB');
        }

        // Create target subfolder if it does not exist (e.g. uploads/products)
        const targetFolder = path.join(this.uploadDir, folder);
        if (!fs.existsSync(targetFolder)) {
            fs.mkdirSync(targetFolder, { recursive: true });
        }

        // Raster dish photos are stored once, at the single menu size
        if (folder === 'products' && /^image\/(jpeg|png|webp|avif)$/.test(file.mimetype)) {
            try {
                return await this.saveDishImage(file.buffer);
            } catch {
                throw new BadRequestException('The image file could not be read. Please try another photo.');
            }
        }

        // Generate unique filename: timestamp-uuid.extension
        const ext = path.extname(file.originalname).toLowerCase();
        const uniqueFileName = `${Date.now()}-${randomUUID()}${ext}`;
        const destinationPath = path.join(targetFolder, uniqueFileName);

        // Save file buffer to disk
        await fs.promises.writeFile(destinationPath, file.buffer);

        // Return the relative storage key/path (e.g., 'products/17300000-uuid.png')
        return `${folder}/${uniqueFileName}`;
    }

    // Resize a dish photo to the standard size and save it as WebP
    async saveDishImage(buffer: Buffer): Promise<string> {
        const resized = await resizeDishImage(buffer);
        const targetFolder = path.join(this.uploadDir, 'products');
        await fs.promises.mkdir(targetFolder, { recursive: true });
        const fileName = `${Date.now()}-${randomUUID()}.webp`;
        await fs.promises.writeFile(path.join(targetFolder, fileName), resized);
        return `products/${fileName}`;
    }

    // 2. Persist an external dish image URL. Stock photos stay hotlinked; others are saved locally.
    async persistDishImageUrl(imageUrl: string): Promise<string> {
        if (!imageUrl || !imageUrl.startsWith('http') || isStockPhotoUrl(imageUrl)) {
            return imageUrl;
        }

        try {
            return await this.saveDishImage(await downloadPublicImage(imageUrl));
        } catch (err: any) {
            console.warn(`Failed to download and persist image from ${imageUrl}: ${err.message}`);
            return imageUrl;
        }
    }

    // Writes a file in one step (temporary file, then rename), so readers never see half a file
    async writeAtomic(relative: string, data: Buffer): Promise<string> {
        const fullPath = this.resolveStored(relative);
        await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
        const temporary = `${fullPath}.${randomUUID()}.tmp`;
        await fs.promises.writeFile(temporary, data);
        await fs.promises.rename(temporary, fullPath);
        return relative;
    }

    async fileExists(relative: string): Promise<boolean> {
        return fs.existsSync(this.resolveStored(relative));
    }

    async readStored(relative: string): Promise<Buffer> {
        return fs.promises.readFile(this.resolveStored(relative));
    }

    private resolveStored(relative: string): string {
        const fullPath = path.resolve(this.uploadDir, relative);
        if (!fullPath.startsWith(this.uploadDir + path.sep)) {
            throw new BadRequestException('Invalid file path');
        }
        return fullPath;
    }

    // 3. Delete a stored file (accepts 'products/x', '/uploads/products/x'; ignores remote URLs)
    async deleteFile(storedPath: string): Promise<boolean> {
        if (!storedPath || storedPath.startsWith('http')) return false;

        try {
            const relative = storedPath.replace(/^\/+/, '').replace(/^uploads\//, '');
            const fullPath = path.resolve(this.uploadDir, relative);
            if (!fullPath.startsWith(this.uploadDir + path.sep)) return false;
            if (fs.existsSync(fullPath)) {
                await fs.promises.unlink(fullPath);
                return true;
            }
        } catch (error) {
            console.warn(`Could not delete file at ${storedPath}:`, error);
        }
        return false;
    }
}
