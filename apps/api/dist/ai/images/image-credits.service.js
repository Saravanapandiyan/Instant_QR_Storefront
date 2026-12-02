"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ImageCreditsService = void 0;
const common_1 = require("@nestjs/common");
let ImageCreditsService = class ImageCreditsService {
    async reserve(tx, restaurantId, taskId, amount) {
        if (amount <= 0)
            return true;
        const debit = await tx.restaurant.updateMany({
            where: { id: restaurantId, creditBalance: { gte: amount } },
            data: { creditBalance: { decrement: amount } },
        });
        if (debit.count !== 1)
            return false;
        await this.record(tx, restaurantId, -amount, 'AI_IMAGE', taskId, `aiimg:reserve:${taskId}`);
        return true;
    }
    async settle(tx, taskId) {
        await tx.aiImageTask.updateMany({
            where: { id: taskId, creditState: 'RESERVED' },
            data: { creditState: 'SETTLED' },
        });
    }
    async refund(tx, taskId) {
        const claimed = await tx.aiImageTask.updateMany({
            where: { id: taskId, creditState: 'RESERVED' },
            data: { creditState: 'REFUNDED' },
        });
        if (claimed.count !== 1)
            return;
        const task = await tx.aiImageTask.findUniqueOrThrow({ where: { id: taskId } });
        const credited = await tx.restaurant.updateMany({
            where: { id: task.restaurantId },
            data: { creditBalance: { increment: task.creditsReserved } },
        });
        if (credited.count !== 1)
            return;
        await this.record(tx, task.restaurantId, task.creditsReserved, 'AI_IMAGE_REFUND', taskId, `aiimg:refund:${taskId}`);
    }
    async record(tx, restaurantId, delta, reason, refId, idempotencyKey) {
        const { creditBalance } = await tx.restaurant.findUniqueOrThrow({
            where: { id: restaurantId },
            select: { creditBalance: true },
        });
        await tx.creditLedger.create({
            data: { restaurantId, delta, reason, refId, idempotencyKey, balanceAfter: creditBalance },
        });
    }
};
exports.ImageCreditsService = ImageCreditsService;
exports.ImageCreditsService = ImageCreditsService = __decorate([
    (0, common_1.Injectable)()
], ImageCreditsService);
//# sourceMappingURL=image-credits.service.js.map