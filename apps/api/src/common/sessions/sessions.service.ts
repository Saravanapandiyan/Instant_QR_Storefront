import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';

/**
 * Ends a person's live connections (new-order updates) when their access changes:
 * password changed, account or staff access turned off, or staff removed.
 * The owner app reconnects by itself; the server then checks the token and access again.
 */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);
  private server: Server | null = null;

  /** Called by the socket gateway once the socket server is up */
  attach(server: Server) {
    this.server = server;
  }

  static userRoom(userId: string) {
    return `user:${userId}`;
  }

  disconnectUser(userId: string | null | undefined) {
    if (!userId || !this.server) return;
    try {
      this.server.in(SessionsService.userRoom(userId)).disconnectSockets(true);
    } catch (err: any) {
      this.logger.warn(`Could not close live connections: ${err?.message || err}`);
    }
  }
}
