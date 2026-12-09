import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, OnGatewayInit } from '@nestjs/websockets';
import { Optional } from '@nestjs/common';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../common/sessions/sessions.service';
import { tokenMatchesPassword } from '../common/sessions/password-version';

/**
 * Served under /api so it reaches the API through the same proxy rule as every other request.
 * Live servers already forward /api (with WebSocket upgrades); a separate /socket.io route was
 * missing there, which is why live updates did not arrive.
 */
export const SOCKET_PATH = '/api/socket.io';

@WebSocketGateway({
  path: SOCKET_PATH,
  cors: {
    origin: true,
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class OrdersGateway implements OnGatewayConnection, OnGatewayInit {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly access: RestaurantAccessService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly sessions?: SessionsService,
  ) {}

  afterInit(server: Server) {
    this.sessions?.attach(server);
  }

  /**
   * Reads the sign-in token the owner app sends (customers connect without one).
   * Removed accounts and tokens from before a password change stay anonymous.
   * Room joins wait for this check (client.data.ready).
   */
  handleConnection(client: Socket) {
    const raw = client.handshake?.auth?.token;
    const token = typeof raw === 'string' && raw.length < 4096 ? raw.replace(/^Bearer\s+/i, '') : '';
    if (!token) return;
    let payload: { sub?: string; pv?: unknown } | null = null;
    try {
      payload = this.jwt.verify<{ sub: string; pv?: unknown }>(token);
    } catch {
      // expired or forged: the socket stays anonymous (order rooms only)
      return;
    }
    const userId = payload?.sub;
    if (!userId) return;
    client.data.ready = this.checkUser(userId, payload?.pv)
      .then((ok) => {
        if (!ok) return;
        client.data.userId = userId;
        void client.join(SessionsService.userRoom(userId));
      })
      .catch(() => undefined);
  }

  private async checkUser(userId: string, pv: unknown): Promise<boolean> {
    if (!this.prisma) return true;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isDeleted: true, passwordHash: true },
    });
    return Boolean(user && !user.isDeleted && tokenMatchesPassword(pv, user.passwordHash));
  }

  /** The signed-in person behind this socket, once the token check has finished */
  private async userOf(client: Socket): Promise<string | undefined> {
    if (client.data?.ready) await client.data.ready;
    return client.data?.userId as string | undefined;
  }

  private extractId(payload: string | Record<string, any>, key: string): string | null {
    const value = typeof payload === 'string' ? payload : payload && typeof payload[key] === 'string' ? payload[key] : null;
    const id = value?.trim();
    return id && id.length <= 64 ? id : null;
  }

  /** Order ids are long random ids handed only to the customer who placed the order */
  @SubscribeMessage('join:order')
  handleJoinOrder(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: string | { orderId?: string },
  ) {
    const orderId = this.extractId(payload, 'orderId');
    if (orderId) {
      void client.join(`order:${orderId}`);
    }
  }

  @SubscribeMessage('leave:order')
  handleLeaveOrder(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: string | { orderId?: string },
  ) {
    const orderId = this.extractId(payload, 'orderId');
    if (orderId) {
      void client.leave(`order:${orderId}`);
    }
  }

  /**
   * A restaurant's live orders: only for its owner and active staff.
   * Staff limited to some outlets get those outlets' orders only (plus restaurant-wide notices).
   */
  @SubscribeMessage('join:restaurant')
  async handleJoinRestaurant(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: string | { restaurantId?: string },
  ) {
    const restaurantId = this.extractId(payload, 'restaurantId');
    const userId = await this.userOf(client);
    if (!restaurantId || !userId) return { ok: false };
    try {
      const access = await this.access.get(userId, restaurantId);
      if (access.branches === 'ALL') {
        await client.join(`restaurant:${restaurantId}`);
      } else {
        await client.join(access.branches.map((b) => `branch:${b}`));
        await client.join(`restaurant-staff:${restaurantId}`);
      }
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  @SubscribeMessage('leave:restaurant')
  async handleLeaveRestaurant(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: string | { restaurantId?: string },
  ) {
    const restaurantId = this.extractId(payload, 'restaurantId');
    if (restaurantId) {
      await client.leave(`restaurant:${restaurantId}`);
      await client.leave(`restaurant-staff:${restaurantId}`);
    }
  }

  @SubscribeMessage('join:branch')
  async handleJoinBranch(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: string | { branchId?: string },
  ) {
    const branchId = this.extractId(payload, 'branchId');
    const userId = await this.userOf(client);
    if (!branchId || !userId) return { ok: false };
    try {
      await this.access.assertBranch(userId, branchId, 'member');
      await client.join(`branch:${branchId}`);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  @SubscribeMessage('leave:branch')
  handleLeaveBranch(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: string | { branchId?: string },
  ) {
    const branchId = this.extractId(payload, 'branchId');
    if (branchId) {
      void client.leave(`branch:${branchId}`);
    }
  }

  /** A new bell notification for a restaurant (the portal reloads its list) */
  emitNotification(restaurantId: string, notification: { id: string; type: string; audience: string; branchId?: string | null }) {
    const rooms = [`restaurant:${restaurantId}`];
    // Outlet-limited staff hear about their outlets, and about restaurant-wide notices
    rooms.push(notification.branchId ? `branch:${notification.branchId}` : `restaurant-staff:${restaurantId}`);
    this.server?.to(rooms).emit('notification:new', { restaurantId, ...notification });
  }

  emitAiImagesUpdated(restaurantId: string, summary: { done: number; failed: number }) {
    this.server?.to([`restaurant:${restaurantId}`, `restaurant-staff:${restaurantId}`]).emit('ai-images:updated', { restaurantId, ...summary });
  }

  /** One delivery per screen even when it is in several of these rooms */
  private orderRooms(order: any, includeOrderRoom: boolean): string[] {
    const rooms: string[] = [];
    if (includeOrderRoom && order.id) rooms.push(`order:${order.id}`);
    if (order.restaurantId) rooms.push(`restaurant:${order.restaurantId}`);
    if (order.branchId) rooms.push(`branch:${order.branchId}`);
    return rooms;
  }

  emitOrderCreated(order: any) {
    if (!this.server || !order) return;
    const rooms = this.orderRooms(order, false);
    if (rooms.length) this.server.to(rooms).emit('order:created', order);
  }

  emitOrderUpdated(order: any) {
    if (!this.server || !order) return;
    const rooms = this.orderRooms(order, true);
    if (rooms.length) this.server.to(rooms).emit('order:updated', order);
  }
}
