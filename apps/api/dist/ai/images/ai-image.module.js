"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiImageModule = void 0;
const common_1 = require("@nestjs/common");
const prisma_module_1 = require("../../prisma/prisma.module");
const storage_module_1 = require("../../common/storage/storage.module");
const orders_module_1 = require("../../orders/orders.module");
const admin_service_1 = require("./admin.service");
const ai_image_config_service_1 = require("./ai-image-config.service");
const ai_image_job_service_1 = require("./ai-image-job.service");
const gemini_batch_client_1 = require("./gemini-batch.client");
const image_credits_service_1 = require("./image-credits.service");
const image_search_service_1 = require("./image-search.service");
const dish_visuals_service_1 = require("./dish-visuals.service");
const registry_1 = require("./providers/registry");
const router_service_1 = require("./router.service");
const worker_service_1 = require("./worker.service");
let AiImageModule = class AiImageModule {
};
exports.AiImageModule = AiImageModule;
exports.AiImageModule = AiImageModule = __decorate([
    (0, common_1.Module)({
        imports: [prisma_module_1.PrismaModule, storage_module_1.StorageModule, orders_module_1.OrdersModule],
        providers: [
            gemini_batch_client_1.GeminiBatchClient,
            registry_1.ProviderRegistry,
            ai_image_config_service_1.AiImageConfigService,
            image_credits_service_1.ImageCreditsService,
            router_service_1.ImageRouterService,
            worker_service_1.AiImageWorkerService,
            ai_image_job_service_1.AiImageJobService,
            admin_service_1.AiImageAdminService,
            image_search_service_1.ImageSearchService,
            dish_visuals_service_1.DishVisualsService,
        ],
        exports: [ai_image_job_service_1.AiImageJobService, admin_service_1.AiImageAdminService, image_search_service_1.ImageSearchService],
    })
], AiImageModule);
//# sourceMappingURL=ai-image.module.js.map