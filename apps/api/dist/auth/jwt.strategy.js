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
exports.JwtStrategy = void 0;
const common_1 = require("@nestjs/common");
const passport_1 = require("@nestjs/passport");
const passport_jwt_1 = require("passport-jwt");
const prisma_service_1 = require("../prisma/prisma.service");
const secrets_1 = require("../common/config/secrets");
const password_version_1 = require("../common/sessions/password-version");
let JwtStrategy = class JwtStrategy extends (0, passport_1.PassportStrategy)(passport_jwt_1.Strategy) {
    prisma;
    constructor(prisma) {
        super({
            jwtFromRequest: passport_jwt_1.ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: (0, secrets_1.jwtSecret)(),
        });
        this.prisma = prisma;
    }
    async validate(payload) {
        const user = await this.prisma.user.findUnique({
            where: { id: payload.sub },
            include: {
                staffProfiles: {
                    where: { isActive: true },
                    include: {
                        restaurant: {
                            select: { id: true, name: true, slug: true },
                        },
                    },
                },
            },
        });
        if (!user || user.isDeleted) {
            throw new common_1.UnauthorizedException('This account is no longer active');
        }
        if (!(0, password_version_1.tokenMatchesPassword)(payload.pv, user.passwordHash)) {
            throw new common_1.UnauthorizedException('Your password was changed. Please sign in again.');
        }
        const { passwordHash, ...sanitizedUser } = user;
        return {
            ...sanitizedUser,
            staffProfiles: sanitizedUser.staffProfiles.map(({ pinCode, ...sp }) => ({ ...sp, hasPin: Boolean(pinCode) })),
        };
    }
};
exports.JwtStrategy = JwtStrategy;
exports.JwtStrategy = JwtStrategy = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], JwtStrategy);
//# sourceMappingURL=jwt.strategy.js.map