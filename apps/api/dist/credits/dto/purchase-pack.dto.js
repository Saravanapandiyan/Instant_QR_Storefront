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
exports.VerifySessionDto = exports.PurchasePackDto = exports.CreateCheckoutDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const CURRENCIES = ['INR', 'USD'];
const upper = ({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
class CreateCheckoutDto {
    restaurantId;
    packId;
    currency;
    returnUrl;
}
exports.CreateCheckoutDto = CreateCheckoutDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The restaurant ID to top up credits for' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], CreateCheckoutDto.prototype, "restaurantId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The pack ID being purchased' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], CreateCheckoutDto.prototype, "packId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: CURRENCIES, description: 'Currency to pay in (must be one the pack is priced in)' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(upper),
    (0, class_validator_1.IsIn)(CURRENCIES),
    __metadata("design:type", String)
], CreateCheckoutDto.prototype, "currency", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'Absolute URL of the owner billing page to come back to (same origin as the request)',
        example: 'https://example.com/owner/billing',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2048),
    (0, class_validator_1.IsUrl)({ require_tld: false, require_protocol: true, protocols: ['http', 'https'] }),
    __metadata("design:type", String)
], CreateCheckoutDto.prototype, "returnUrl", void 0);
class PurchasePackDto extends CreateCheckoutDto {
    paymentMethod;
    idempotencyKey;
}
exports.PurchasePackDto = PurchasePackDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        example: 'STRIPE',
        description: 'Payment method (only STRIPE is used)',
        enum: ['STRIPE', 'RAZORPAY', 'MOCK_CARD'],
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['STRIPE', 'RAZORPAY', 'MOCK_CARD']),
    __metadata("design:type", String)
], PurchasePackDto.prototype, "paymentMethod", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Optional client idempotency key' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], PurchasePackDto.prototype, "idempotencyKey", void 0);
class VerifySessionDto {
    sessionId;
}
exports.VerifySessionDto = VerifySessionDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Stripe Checkout session id' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], VerifySessionDto.prototype, "sessionId", void 0);
//# sourceMappingURL=purchase-pack.dto.js.map