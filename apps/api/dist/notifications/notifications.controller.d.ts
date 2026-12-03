import { NotificationsService } from './notifications.service';
declare class MarkSeenDto {
    restaurantId: string;
}
export declare class NotificationsController {
    private readonly notifications;
    constructor(notifications: NotificationsService);
    list(user: any, restaurantId: string, limit?: string): Promise<{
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
    markSeen(user: any, dto: MarkSeenDto): Promise<{
        unread: number;
    }>;
}
export {};
