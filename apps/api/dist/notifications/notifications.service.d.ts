import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OrdersGateway } from '../orders/orders.gateway';
import { PushService } from '../push/push.service';
export type NotificationType = 'ORDER_WAITING' | 'CREDITS_LOW' | 'CREDITS_EXHAUSTED' | 'AI_PHOTOS_DONE' | 'AI_PHOTOS_FAILED';
export type NotificationAudience = 'orders' | 'billing' | 'menu';
interface NewNotification {
    restaurantId: string;
    branchId?: string | null;
    type: NotificationType;
    audience: NotificationAudience;
    title: string;
    body: string;
    link: string;
    push?: boolean;
}
export declare const LOW_CREDITS = 20;
export declare class NotificationsService implements OnModuleInit, OnModuleDestroy {
    private readonly prisma;
    private readonly gateway;
    private readonly push?;
    private readonly logger;
    private timer;
    constructor(prisma: PrismaService, gateway: OrdersGateway, push?: PushService | undefined);
    onModuleInit(): void;
    onModuleDestroy(): void;
    create(input: NewNotification): Promise<{
        type: string;
        title: string;
        id: string;
        createdAt: Date;
        link: string;
        restaurantId: string;
        branchId: string | null;
        audience: string;
        body: string;
    }>;
    creditsChanged(restaurantId: string, before: number, after: number): Promise<void>;
    aiPhotosFinished(restaurantId: string, done: number, failed: number): Promise<void>;
    remindWaitingOrders(): Promise<void>;
    list(userId: string, restaurantId: string, limit?: number): Promise<{
        items: {
            unread: boolean;
            type: string;
            title: string;
            id: string;
            createdAt: Date;
            link: string;
            restaurantId: string;
            branchId: string | null;
            audience: string;
            body: string;
        }[];
        unread: number;
    }>;
    markSeen(userId: string, restaurantId: string): Promise<{
        unread: number;
    }>;
    private access;
    private audiencesFor;
    private branchFilter;
    private recipients;
}
export {};
