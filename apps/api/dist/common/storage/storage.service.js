"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StorageService = exports.UPLOAD_LIMITS = void 0;
exports.detectImageFormat = detectImageFormat;
exports.reencodeImage = reencodeImage;
require("multer");
const common_1 = require("@nestjs/common");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const crypto_1 = require("crypto");
const sharp_1 = __importDefault(require("sharp"));
const dish_image_util_1 = require("./dish-image.util");
const upload_limits_1 = require("./upload-limits");
var upload_limits_2 = require("./upload-limits");
Object.defineProperty(exports, "UPLOAD_LIMITS", { enumerable: true, get: function () { return upload_limits_2.UPLOAD_LIMITS; } });
const MAX_INPUT_PIXELS = 50_000_000;
async function detectImageFormat(buffer) {
    try {
        const meta = await (0, sharp_1.default)(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
        const format = meta.format;
        if (!format || !meta.width || !meta.height)
            return null;
        return upload_limits_1.UPLOAD_IMAGE_FORMATS.includes(format) ? format : null;
    }
    catch {
        return null;
    }
}
async function reencodeImage(buffer, format) {
    if (format === 'gif') {
        return (0, sharp_1.default)(buffer, { animated: true, limitInputPixels: MAX_INPUT_PIXELS }).gif().toBuffer();
    }
    const image = (0, sharp_1.default)(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
    if (format === 'jpeg')
        return image.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    if (format === 'png')
        return image.png({ compressionLevel: 9 }).toBuffer();
    return image.webp({ quality: 85 }).toBuffer();
}
let StorageService = class StorageService {
    uploadDir = path.resolve(process.cwd(), 'uploads');
    constructor() {
        if (!fs.existsSync(this.uploadDir)) {
            fs.mkdirSync(this.uploadDir, { recursive: true });
        }
    }
    async uploadFile(file, folder = 'products') {
        if (!file?.buffer?.length) {
            throw new common_1.BadRequestException('No file provided');
        }
        if (file.buffer.length > upload_limits_1.UPLOAD_LIMITS.fileSize) {
            throw new common_1.BadRequestException('Image size cannot exceed 5MB');
        }
        if (!/^[a-z0-9-]+(\/[a-z0-9-]+)*$/i.test(folder)) {
            throw new common_1.BadRequestException('Invalid upload folder');
        }
        const format = await detectImageFormat(file.buffer);
        if (!format) {
            throw new common_1.BadRequestException('Only JPG, PNG, WebP and GIF images are allowed');
        }
        if (folder === 'products' && format !== 'gif') {
            try {
                return await this.saveDishImage(file.buffer);
            }
            catch {
                throw new common_1.BadRequestException('The image file could not be read. Please try another photo.');
            }
        }
        let data;
        try {
            data = await reencodeImage(file.buffer, format);
        }
        catch {
            throw new common_1.BadRequestException('The image file could not be read. Please try another photo.');
        }
        const uniqueFileName = `${Date.now()}-${(0, crypto_1.randomUUID)()}${upload_limits_1.UPLOAD_EXTENSIONS[format]}`;
        return this.writeAtomic(`${folder}/${uniqueFileName}`, data);
    }
    async saveDishImage(buffer) {
        const resized = await (0, dish_image_util_1.resizeDishImage)(buffer);
        const targetFolder = path.join(this.uploadDir, 'products');
        await fs.promises.mkdir(targetFolder, { recursive: true });
        const fileName = `${Date.now()}-${(0, crypto_1.randomUUID)()}.webp`;
        await fs.promises.writeFile(path.join(targetFolder, fileName), resized);
        return `products/${fileName}`;
    }
    async persistDishImageUrl(imageUrl) {
        if (!imageUrl || !imageUrl.startsWith('http') || (0, dish_image_util_1.isStockPhotoUrl)(imageUrl)) {
            return imageUrl;
        }
        try {
            return await this.saveDishImage(await (0, dish_image_util_1.downloadPublicImage)(imageUrl));
        }
        catch (err) {
            console.warn(`Failed to download and persist image from ${imageUrl}: ${err.message}`);
            return imageUrl;
        }
    }
    async writeAtomic(relative, data) {
        const fullPath = this.resolveStored(relative);
        await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
        const temporary = `${fullPath}.${(0, crypto_1.randomUUID)()}.tmp`;
        await fs.promises.writeFile(temporary, data);
        await fs.promises.rename(temporary, fullPath);
        return relative;
    }
    async fileExists(relative) {
        return fs.existsSync(this.resolveStored(relative));
    }
    async readStored(relative) {
        return fs.promises.readFile(this.resolveStored(relative));
    }
    resolveStored(relative) {
        const fullPath = path.resolve(this.uploadDir, relative);
        if (!fullPath.startsWith(this.uploadDir + path.sep)) {
            throw new common_1.BadRequestException('Invalid file path');
        }
        return fullPath;
    }
    async deleteFile(storedPath) {
        if (!storedPath || storedPath.startsWith('http'))
            return false;
        try {
            const relative = storedPath.replace(/^\/+/, '').replace(/^uploads\//, '');
            const fullPath = path.resolve(this.uploadDir, relative);
            if (!fullPath.startsWith(this.uploadDir + path.sep))
                return false;
            if (fs.existsSync(fullPath)) {
                await fs.promises.unlink(fullPath);
                return true;
            }
        }
        catch (error) {
            console.warn(`Could not delete file at ${storedPath}:`, error);
        }
        return false;
    }
};
exports.StorageService = StorageService;
exports.StorageService = StorageService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], StorageService);
//# sourceMappingURL=storage.service.js.map