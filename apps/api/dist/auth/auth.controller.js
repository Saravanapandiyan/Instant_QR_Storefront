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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthController = void 0;
const common_1 = require("@nestjs/common");
const rate_limit_guard_1 = require("../common/guards/rate-limit.guard");
const qr_login_dto_1 = require("./dto/qr-login.dto");
const swagger_1 = require("@nestjs/swagger");
const auth_service_1 = require("./auth.service");
const register_dto_1 = require("./dto/register.dto");
const login_dto_1 = require("./dto/login.dto");
const bootstrap_super_admin_dto_1 = require("./dto/bootstrap-super-admin.dto");
const update_profile_dto_1 = require("./dto/update-profile.dto");
const change_password_dto_1 = require("./dto/change-password.dto");
const jwt_auth_guard_1 = require("./guards/jwt-auth.guard");
const current_user_decorator_1 = require("./decorators/current-user.decorator");
let AuthController = class AuthController {
    authService;
    constructor(authService) {
        this.authService = authService;
    }
    register(dto) {
        return this.authService.register(dto);
    }
    login(dto) {
        return this.authService.login(dto);
    }
    createQrLogin(user, req) {
        return this.authService.createQrLogin(user.id, req.ip);
    }
    redeemQrLogin(dto, req) {
        return this.authService.redeemQrLogin(dto.token, req.ip);
    }
    getProfile(user) {
        return user;
    }
    updateProfile(user, dto) {
        return this.authService.updateProfile(user.id, dto);
    }
    changePassword(user, dto) {
        return this.authService.changePassword(user.id, dto.currentPassword, dto.newPassword);
    }
    getAdminStatus() {
        return this.authService.getAdminStatus();
    }
    bootstrapSuperAdmin(dto) {
        return this.authService.bootstrapSuperAdmin(dto);
    }
    adminLogin(dto) {
        return this.authService.adminLogin(dto);
    }
};
exports.AuthController = AuthController;
__decorate([
    (0, common_1.Post)('register'),
    (0, common_1.UseGuards)(rate_limit_guard_1.RateLimitGuard),
    (0, rate_limit_guard_1.RateLimit)({ limit: 5, windowMs: 60_000 }),
    (0, swagger_1.ApiOperation)({ summary: 'Register a new restaurant owner account' }),
    (0, swagger_1.ApiResponse)({ status: 201, description: 'Account registered successfully.' }),
    (0, swagger_1.ApiResponse)({ status: 409, description: 'Email already exists.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [register_dto_1.RegisterDto]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "register", null);
__decorate([
    (0, common_1.Post)('login'),
    (0, common_1.UseGuards)(rate_limit_guard_1.RateLimitGuard),
    (0, rate_limit_guard_1.RateLimit)({ limit: 10, windowMs: 60_000 }),
    (0, swagger_1.ApiOperation)({ summary: 'Login to restaurant owner account' }),
    (0, swagger_1.ApiResponse)({ status: 200, description: 'Login successful, returns JWT token.' }),
    (0, swagger_1.ApiResponse)({ status: 401, description: 'Invalid email or password.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [login_dto_1.LoginDto]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "login", null);
__decorate([
    (0, common_1.Post)('qr-login/create'),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, rate_limit_guard_1.RateLimitGuard),
    (0, rate_limit_guard_1.RateLimit)({ limit: 10, windowMs: 60_000 }),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: 'Create a one-time QR sign-in code (valid 2 minutes) to sign in another device' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "createQrLogin", null);
__decorate([
    (0, common_1.Post)('qr-login/redeem'),
    (0, common_1.UseGuards)(rate_limit_guard_1.RateLimitGuard),
    (0, rate_limit_guard_1.RateLimit)({ limit: 10, windowMs: 60_000 }),
    (0, swagger_1.ApiOperation)({ summary: 'Exchange a one-time QR sign-in code for a session' }),
    (0, swagger_1.ApiResponse)({ status: 201, description: 'Signed in.' }),
    (0, swagger_1.ApiResponse)({ status: 401, description: 'Code expired or already used.' }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qr_login_dto_1.RedeemQrLoginDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "redeemQrLogin", null);
__decorate([
    (0, common_1.Get)('me'),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: 'Get current logged-in user profile' }),
    (0, swagger_1.ApiResponse)({ status: 200, description: 'Returns current authenticated user.' }),
    (0, swagger_1.ApiResponse)({ status: 401, description: 'Missing or invalid token.' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "getProfile", null);
__decorate([
    (0, common_1.Patch)('profile'),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: 'Update current user profile (name, email, phone)' }),
    (0, swagger_1.ApiResponse)({ status: 200, description: 'Profile updated successfully.' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, update_profile_dto_1.UpdateProfileDto]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "updateProfile", null);
__decorate([
    (0, common_1.Patch)('change-password'),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard),
    (0, swagger_1.ApiBearerAuth)(),
    (0, swagger_1.ApiOperation)({ summary: 'Change current user password' }),
    (0, swagger_1.ApiResponse)({ status: 200, description: 'Password changed successfully.' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, change_password_dto_1.ChangePasswordDto]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "changePassword", null);
__decorate([
    (0, common_1.Get)('admin/status'),
    (0, swagger_1.ApiOperation)({ summary: 'Check if platform has an initialized Super Admin' }),
    (0, swagger_1.ApiResponse)({ status: 200, description: 'Returns bootstrap availability status.' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "getAdminStatus", null);
__decorate([
    (0, common_1.Post)('admin/bootstrap'),
    (0, common_1.UseGuards)(rate_limit_guard_1.RateLimitGuard),
    (0, rate_limit_guard_1.RateLimit)({ limit: 5, windowMs: 60_000 }),
    (0, swagger_1.ApiOperation)({ summary: 'Bootstrap initial Super Admin or add with setup secret' }),
    (0, swagger_1.ApiResponse)({ status: 201, description: 'Super Admin created successfully, returns JWT.' }),
    (0, swagger_1.ApiResponse)({ status: 403, description: 'Bootstrap locked; invalid setup key.' }),
    (0, swagger_1.ApiResponse)({ status: 409, description: 'Email already exists.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bootstrap_super_admin_dto_1.BootstrapSuperAdminDto]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "bootstrapSuperAdmin", null);
__decorate([
    (0, common_1.Post)('admin/login'),
    (0, common_1.UseGuards)(rate_limit_guard_1.RateLimitGuard),
    (0, rate_limit_guard_1.RateLimit)({ limit: 10, windowMs: 60_000 }),
    (0, swagger_1.ApiOperation)({ summary: 'Dedicated Super Admin login for Platform Control Plane' }),
    (0, swagger_1.ApiResponse)({ status: 200, description: 'Login successful, returns JWT token.' }),
    (0, swagger_1.ApiResponse)({ status: 401, description: 'Invalid email or password.' }),
    (0, swagger_1.ApiResponse)({ status: 403, description: 'Access denied: User is not a Super Admin.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [login_dto_1.LoginDto]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "adminLogin", null);
exports.AuthController = AuthController = __decorate([
    (0, swagger_1.ApiTags)('auth'),
    (0, common_1.Controller)('auth'),
    __metadata("design:paramtypes", [auth_service_1.AuthService])
], AuthController);
//# sourceMappingURL=auth.controller.js.map