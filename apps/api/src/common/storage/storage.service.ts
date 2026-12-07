import "multer";
import { Injectable, BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { downloadPublicImage, isStockPhotoUrl, resizeDishImage } from './dish-image.util';
import { UPLOAD_EXTENSIONS, UPLOAD_IMAGE_FORMATS, UPLOAD_LIMITS, UploadImageFormat } from './upload-limits';

export { UPLOAD_LIMITS } from './upload-limits';

const MAX_INPUT_PIXELS = 50_000_000;

/** The picture type read from the file's bytes, or null when it is not an allowed picture */
export async function detectImageFormat(buffer: Buffer): Promise<UploadImageFormat | null> {
    try {
        const meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
        const format = meta.format as string | undefined;
        if (!format || !meta.width || !meta.height) return null;
        return (UPLOAD_IMAGE_FORMATS as readonly string[]).includes(format) ? (format as UploadImageFormat) : null;
    } catch {
        return null;
    }
}

/** Decodes and writes the picture again in the same format (drops metadata and anything hidden in it) */
export async function reencodeImage(buffer: Buffer, format: UploadImageFormat): Promise<Buffer> {
    if (format === 'gif') {
        return sharp(buffer, { animated: true, limitInputPixels: MAX_INPUT_PIXELS }).gif().toBuffer();
    }
    const image = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
    if (format === 'jpeg') return image.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    if (format === 'png') return image.png({ compressionLevel: 9 }).toBuffer();
    return image.webp({ quality: 85 }).toBuffer();
}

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

    // 1. Upload a picture to a specific subfolder (e.g., 'products', 'branding').
    // The type is read from the file's bytes; only JPG, PNG, WebP and GIF are accepted (no SVG / HTML).
    // Every picture is re-encoded, which also removes hidden data (location, camera details, scripts).
    async uploadFile(file: Express.Multer.File, folder: string = 'products'): Promise<string> {
        if (!file?.buffer?.length) {
            throw new BadRequestException('No file provided');
        }
        if (file.buffer.length > UPLOAD_LIMITS.fileSize) {
            throw new BadRequestException('Image size cannot exceed 5MB');
        }
        if (!/^[a-z0-9-]+(\/[a-z0-9-]+)*$/i.test(folder)) {
            throw new BadRequestException('Invalid upload folder');
        }

        const format = await detectImageFormat(file.buffer);
        if (!format) {
            throw new BadRequestException('Only JPG, PNG, WebP and GIF images are allowed');
        }

        // Raster dish photos are stored once, at the single menu size
        if (folder === 'products' && format !== 'gif') {
            try {
                return await this.saveDishImage(file.buffer);
            } catch {
                throw new BadRequestException('The image file could not be read. Please try another photo.');
            }
        }

        let data: Buffer;
        try {
            data = await reencodeImage(file.buffer, format);
        } catch {
            throw new BadRequestException('The image file could not be read. Please try another photo.');
        }

        // Name and extension come from us, never from the uploaded file name
        const uniqueFileName = `${Date.now()}-${randomUUID()}${UPLOAD_EXTENSIONS[format]}`;
        return this.writeAtomic(`${folder}/${uniqueFileName}`, data);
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
