"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DISH_IMAGE_HEIGHT = exports.DISH_IMAGE_WIDTH = void 0;
exports.resizeDishImage = resizeDishImage;
exports.validateGeneratedImage = validateGeneratedImage;
exports.isStockPhotoUrl = isStockPhotoUrl;
exports.isPrivateAddress = isPrivateAddress;
exports.downloadPublicImage = downloadPublicImage;
const sharp_1 = __importDefault(require("sharp"));
const promises_1 = require("dns/promises");
const net_1 = require("net");
exports.DISH_IMAGE_WIDTH = 480;
exports.DISH_IMAGE_HEIGHT = 320;
const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024;
const STOCK_HOSTS = ['images.unsplash.com', 'images.pexels.com'];
async function resizeDishImage(input) {
    return (0, sharp_1.default)(input, { limitInputPixels: 50_000_000 })
        .rotate()
        .resize(exports.DISH_IMAGE_WIDTH, exports.DISH_IMAGE_HEIGHT, { fit: 'cover', position: 'centre' })
        .webp({ quality: 80 })
        .toBuffer();
}
async function validateGeneratedImage(input) {
    if (input.length < 100 || input.length > MAX_DOWNLOAD_BYTES * 2) {
        throw new Error('Image size is out of range');
    }
    const meta = await (0, sharp_1.default)(input, { limitInputPixels: 50_000_000 }).metadata();
    if (!['jpeg', 'png', 'webp'].includes(meta.format || '')) {
        throw new Error('Unsupported image type');
    }
    if ((meta.width || 0) < 64 || (meta.height || 0) < 64)
        throw new Error('Image is too small');
    return resizeDishImage(input);
}
function isStockPhotoUrl(url) {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' && STOCK_HOSTS.includes(parsed.hostname);
    }
    catch {
        return false;
    }
}
function isPrivateAddress(address) {
    if ((0, net_1.isIP)(address) === 4) {
        const [a, b] = address.split('.').map(Number);
        return (a === 0 ||
            a === 10 ||
            a === 127 ||
            (a === 100 && b >= 64 && b <= 127) ||
            (a === 169 && b === 254) ||
            (a === 172 && b >= 16 && b <= 31) ||
            (a === 192 && b === 168) ||
            a >= 224);
    }
    const v6 = address.toLowerCase();
    if (v6.startsWith('::ffff:'))
        return isPrivateAddress(v6.slice(7));
    return v6 === '::' || v6 === '::1' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith('ff');
}
async function assertPublicHttps(url) {
    if (url.protocol !== 'https:')
        throw new Error('Only https image URLs are allowed');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addresses = (0, net_1.isIP)(host) ? [{ address: host }] : await (0, promises_1.lookup)(host, { all: true });
    if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
        throw new Error('Image URL points to a private network');
    }
}
async function downloadPublicImage(rawUrl) {
    let url = new URL(rawUrl);
    for (let redirects = 0; redirects <= 3; redirects++) {
        await assertPublicHttps(url);
        const res = await fetch(url, {
            redirect: 'manual',
            signal: AbortSignal.timeout(10000),
            headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*' },
        });
        const location = res.headers.get('location');
        if (res.status >= 300 && res.status < 400 && location) {
            url = new URL(location, url);
            continue;
        }
        if (!res.ok || !res.body)
            throw new Error(`Image download failed with status ${res.status}`);
        if (!(res.headers.get('content-type') || '').startsWith('image/')) {
            throw new Error('URL did not return an image');
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of res.body) {
            size += chunk.length;
            if (size > MAX_DOWNLOAD_BYTES)
                throw new Error('Image is larger than 10MB');
            chunks.push(chunk);
        }
        return Buffer.concat(chunks);
    }
    throw new Error('Too many redirects');
}
//# sourceMappingURL=dish-image.util.js.map