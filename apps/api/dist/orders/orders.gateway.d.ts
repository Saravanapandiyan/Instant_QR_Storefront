import { Server, Socket } from 'socket.io';
export declare const SOCKET_PATH = "/api/socket.io";
export declare class OrdersGateway {
    server: Server;
    private extractId;
    handleJoinOrder(client: Socket, payload: string | {
        orderId?: string;
    }): void;
    handleLeaveOrder(client: Socket, payload: string | {
        orderId?: string;
    }): void;
    handleJoinRestaurant(client: Socket, payload: string | {
        restaurantId?: string;
    }): void;
    handleLeaveRestaurant(client: Socket, payload: string | {
        restaurantId?: string;
    }): void;
    handleJoinBranch(client: Socket, payload: string | {
        branchId?: string;
    }): void;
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
    emitOrderCreated(order: any): void;
    emitOrderUpdated(order: any): void;
}
