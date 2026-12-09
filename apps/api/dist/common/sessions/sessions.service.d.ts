import type { Server } from 'socket.io';
export declare class SessionsService {
    private readonly logger;
    private server;
    attach(server: Server): void;
    static userRoom(userId: string): string;
    disconnectUser(userId: string | null | undefined): void;
}
