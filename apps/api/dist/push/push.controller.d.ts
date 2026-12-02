import { PushService } from './push.service';
declare class PushTokenDto {
    token: string;
}
declare class WatchOrderDto extends PushTokenDto {
    link?: string;
}
export declare class PushController {
    private readonly push;
    constructor(push: PushService);
    register(user: any, dto: PushTokenDto, userAgent?: string): Promise<{
        enabled: boolean;
    }>;
    remove(user: any, dto: PushTokenDto): Promise<{
        removed: boolean;
    }>;
    watch(orderId: string, dto: WatchOrderDto): Promise<{
        watching: boolean;
        message: string;
        enabled?: undefined;
    } | {
        watching: boolean;
        enabled: boolean;
        message?: undefined;
    }>;
}
export {};
