import { OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
interface OrderForPush {
    id: string;
    orderNumber: number;
    restaurantId: string;
    branchId: string;
    tableNumber?: string | null;
    orderType?: string | null;
    status?: string | null;
    cancelReason?: string | null;
    items?: unknown[];
    branch?: {
        name?: string | null;
    } | null;
    restaurant?: {
        name?: string | null;
        logoUrl?: string | null;
    } | null;
}
export declare class PushService implements OnModuleInit {
    private readonly prisma;
    private readonly logger;
    private messaging;
    constructor(prisma: PrismaService);
    onModuleInit(): void;
    get enabled(): boolean;
    registerStaffDevice(userId: string, token: string, userAgent?: string): Promise<{
        enabled: boolean;
    }>;
    removeStaffDevice(userId: string, token: string): Promise<{
        removed: boolean;
    }>;
    removeDeviceByToken(token: string): Promise<{
        removed: boolean;
    }>;
    watchOrder(orderId: string, token: string, link?: string): Promise<{
        watching: boolean;
        message: string;
        enabled?: undefined;
    } | {
        watching: boolean;
        enabled: boolean;
        message?: undefined;
    }>;
    notifyNewOrder(order: OrderForPush): Promise<void>;
    notifyKitchen(order: OrderForPush): Promise<void>;
    notifyCustomer(order: OrderForPush): Promise<void>;
    private recipients;
    notifyUsers(userIds: string[], payload: {
        title: string;
        body: string;
        link: string;
        tag: string;
    }): Promise<void>;
    private sendToUsers;
    private send;
    private cleanToken;
    private safeIcon;
    private safeLink;
}
export {};
