"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteStoredFileIfUnused = deleteStoredFileIfUnused;
exports.assertClientLogoUrl = assertClientLogoUrl;
const common_1 = require("@nestjs/common");
function storedVariants(stored) {
    const relative = stored.replace(/^\/+/, '').replace(/^uploads\//, '');
    return [relative, `/uploads/${relative}`, `uploads/${relative}`, `/${relative}`];
}
async function deleteStoredFileIfUnused(prisma, storage, stored) {
    if (!stored || /^https?:\/\//i.test(stored))
        return;
    const variants = storedVariants(stored);
    const [restaurants, branches, products] = await Promise.all([
        prisma.restaurant.count({ where: { logoUrl: { in: variants } } }),
        prisma.branch.count({ where: { logoUrl: { in: variants } } }),
        prisma.product.count({ where: { imageUrl: { in: variants } } }),
    ]);
    if (restaurants + branches + products > 0)
        return;
    await storage.deleteFile(stored);
}
function assertClientLogoUrl(value, current) {
    if (value === undefined || value === null || value === '')
        return;
    if (typeof value !== 'string')
        throw new common_1.BadRequestException('Logo URL is not valid');
    if (current && value === current)
        return;
    if (/^https?:\/\/\S+$/i.test(value))
        return;
    throw new common_1.BadRequestException('Logo URL is not valid. Upload the logo as a file instead.');
}
//# sourceMappingURL=file-usage.js.map