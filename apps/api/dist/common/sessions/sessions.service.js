"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var SessionsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionsService = void 0;
const common_1 = require("@nestjs/common");
let SessionsService = SessionsService_1 = class SessionsService {
    logger = new common_1.Logger(SessionsService_1.name);
    server = null;
    attach(server) {
        this.server = server;
    }
    static userRoom(userId) {
        return `user:${userId}`;
    }
    disconnectUser(userId) {
        if (!userId || !this.server)
            return;
        try {
            this.server.in(SessionsService_1.userRoom(userId)).disconnectSockets(true);
        }
        catch (err) {
            this.logger.warn(`Could not close live connections: ${err?.message || err}`);
        }
    }
};
exports.SessionsService = SessionsService;
exports.SessionsService = SessionsService = SessionsService_1 = __decorate([
    (0, common_1.Injectable)()
], SessionsService);
//# sourceMappingURL=sessions.service.js.map