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
exports.AdjustCreditsDto = void 0;
const class_validator_1 = require("class-validator");
class AdjustCreditsDto {
    delta;
    reason;
    notes;
}
exports.AdjustCreditsDto = AdjustCreditsDto;
__decorate([
    (0, class_validator_1.IsInt)({ message: 'Enter a whole number of credits' }),
    (0, class_validator_1.NotEquals)(0, { message: 'Enter a number other than 0' }),
    (0, class_validator_1.Min)(-100000),
    (0, class_validator_1.Max)(100000),
    __metadata("design:type", Number)
], AdjustCreditsDto.prototype, "delta", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)({ message: 'Give a reason' }),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], AdjustCreditsDto.prototype, "reason", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], AdjustCreditsDto.prototype, "notes", void 0);
//# sourceMappingURL=adjust-credits.dto.js.map