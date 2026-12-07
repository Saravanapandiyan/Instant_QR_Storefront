"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UpdateTranslationDto = exports.TranslateMenuDto = exports.RetryImagesDto = exports.QueueImagesDto = exports.BulkImportMenuDto = exports.SearchDishImageDto = exports.GenerateDescriptionDto = exports.QuickSetupDto = exports.MenuCategoryDto = exports.MenuItemDto = exports.ImageCreditDto = void 0;
const role_presets_1 = require("../../staff/role-presets");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
class ImageCreditDto {
    source;
    name;
    link;
    downloadLocation;
}
exports.ImageCreditDto = ImageCreditDto;
__decorate([
    (0, class_validator_1.IsIn)(['unsplash', 'pexels']),
    __metadata("design:type", String)
], ImageCreditDto.prototype, "source", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ImageCreditDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ImageCreditDto.prototype, "link", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], ImageCreditDto.prototype, "downloadLocation", void 0);
class MenuItemDto {
    name;
    nameEn;
    descriptionEn;
    price;
    description;
    imageUrl;
    imageCredit;
    generateImage;
    allowDuplicate;
}
exports.MenuItemDto = MenuItemDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], MenuItemDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], MenuItemDto.prototype, "nameEn", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], MenuItemDto.prototype, "descriptionEn", void 0);
__decorate([
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0, { message: 'Price cannot be negative' }),
    (0, class_validator_1.Max)(10_000_000),
    __metadata("design:type", Number)
], MenuItemDto.prototype, "price", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], MenuItemDto.prototype, "description", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], MenuItemDto.prototype, "imageUrl", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => ImageCreditDto),
    __metadata("design:type", ImageCreditDto)
], MenuItemDto.prototype, "imageCredit", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], MenuItemDto.prototype, "generateImage", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], MenuItemDto.prototype, "allowDuplicate", void 0);
class MenuCategoryDto {
    name;
    nameEn;
    items;
}
exports.MenuCategoryDto = MenuCategoryDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], MenuCategoryDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], MenuCategoryDto.prototype, "nameEn", void 0);
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => MenuItemDto),
    __metadata("design:type", Array)
], MenuCategoryDto.prototype, "items", void 0);
class QuickSetupDto {
    restaurantName;
    currency;
    serviceType;
    address;
    latitude;
    longitude;
    orderRadiusMeters;
    geofenceEnabled;
    tablesCount;
    staffName;
    staffEmail;
    staffPassword;
    staffRole;
    staffPin;
    categories;
}
exports.QuickSetupDto = QuickSetupDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], QuickSetupDto.prototype, "restaurantName", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], QuickSetupDto.prototype, "currency", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], QuickSetupDto.prototype, "serviceType", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], QuickSetupDto.prototype, "address", void 0);
__decorate([
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-90),
    (0, class_validator_1.Max)(90),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], QuickSetupDto.prototype, "latitude", void 0);
__decorate([
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-180),
    (0, class_validator_1.Max)(180),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], QuickSetupDto.prototype, "longitude", void 0);
__decorate([
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(10),
    (0, class_validator_1.Max)(5000),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], QuickSetupDto.prototype, "orderRadiusMeters", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], QuickSetupDto.prototype, "geofenceEnabled", void 0);
__decorate([
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Number)
], QuickSetupDto.prototype, "tablesCount", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], QuickSetupDto.prototype, "staffName", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], QuickSetupDto.prototype, "staffEmail", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.MinLength)(8, { message: 'Staff password must be at least 8 characters' }),
    __metadata("design:type", String)
], QuickSetupDto.prototype, "staffPassword", void 0);
__decorate([
    (0, class_validator_1.IsIn)(role_presets_1.STAFF_ROLES),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], QuickSetupDto.prototype, "staffRole", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(\d{4,6})?$/, { message: 'PIN must be 4 to 6 digits' }),
    __metadata("design:type", String)
], QuickSetupDto.prototype, "staffPin", void 0);
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => MenuCategoryDto),
    __metadata("design:type", Array)
], QuickSetupDto.prototype, "categories", void 0);
class GenerateDescriptionDto {
    dishName;
    categoryName;
}
exports.GenerateDescriptionDto = GenerateDescriptionDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], GenerateDescriptionDto.prototype, "dishName", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], GenerateDescriptionDto.prototype, "categoryName", void 0);
class SearchDishImageDto {
    dishName;
    categoryName;
    refresh;
}
exports.SearchDishImageDto = SearchDishImageDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SearchDishImageDto.prototype, "dishName", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], SearchDishImageDto.prototype, "categoryName", void 0);
__decorate([
    (0, class_validator_1.IsBoolean)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], SearchDishImageDto.prototype, "refresh", void 0);
class BulkImportMenuDto {
    restaurantId;
    categories;
}
exports.BulkImportMenuDto = BulkImportMenuDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], BulkImportMenuDto.prototype, "restaurantId", void 0);
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => MenuCategoryDto),
    __metadata("design:type", Array)
], BulkImportMenuDto.prototype, "categories", void 0);
class QueueImagesDto {
    restaurantId;
    productIds;
    idempotencyKey;
}
exports.QueueImagesDto = QueueImagesDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], QueueImagesDto.prototype, "restaurantId", void 0);
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], QueueImagesDto.prototype, "productIds", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], QueueImagesDto.prototype, "idempotencyKey", void 0);
class RetryImagesDto {
    restaurantId;
}
exports.RetryImagesDto = RetryImagesDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], RetryImagesDto.prototype, "restaurantId", void 0);
class TranslateMenuDto {
    restaurantId;
    targetLanguages;
}
exports.TranslateMenuDto = TranslateMenuDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], TranslateMenuDto.prototype, "restaurantId", void 0);
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.ArrayMaxSize)(12),
    __metadata("design:type", Array)
], TranslateMenuDto.prototype, "targetLanguages", void 0);
class UpdateTranslationDto {
    langCode;
    name;
    description;
}
exports.UpdateTranslationDto = UpdateTranslationDto;
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateTranslationDto.prototype, "langCode", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateTranslationDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", String)
], UpdateTranslationDto.prototype, "description", void 0);
//# sourceMappingURL=ai.dto.js.map