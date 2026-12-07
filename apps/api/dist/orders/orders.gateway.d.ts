import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection } from '@nestjs/websockets';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
export declare const SOCKET_PATH = "/api/socket.io";
export declare class OrdersGateway implements OnGatewayConnection {
    private readonly jwt;
    private readonly access;
    server: Server;
    constructor(jwt: JwtService, access: RestaurantAccessService);
    handleConnection(client: Socket): void;
    private extractId;
    handleJoinOrder(client: Socket, payload: string | {
        orderId?: string;
    }): void;
    handleLeaveOrder(client: Socket, payload: string | {
        orderId?: string;
    }): void;
    handleJoinRestaurant(client: Socket, payload: string | {
        restaurantId?: string;
    }): Promise<{
        ok: boolean;
    }>;
    handleLeaveRestaurant(client: Socket, payload: string | {
        restaurantId?: string;
    }): Promise<void>;
    handleJoinBranch(client: Socket, payload: string | {
        branchId?: string;
    }): Promise<{
        ok: boolean;
    }>;
    handleLeaveBranch(client: Socket, payload: string | {
        branchId?: string;
    }): void;
    emitNotification(restaurantId: string, notification: {
        id: string;
        type: string;
        audience: string;
        branchId?: string | null;
    }): void;
    emitAiImagesUpdated(restaurantId: string, summary: {
        done: number;
        failed: number;
    }): void;
    private orderRooms;
    emitOrderCreated(order: any): void;
    emitOrderUpdated(order: any): void;
}
