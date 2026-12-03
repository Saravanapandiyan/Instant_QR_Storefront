import { ForbiddenException, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OrdersGateway } from '../orders/orders.gateway';
import { PushService } from '../push/push.service';

export type NotificationType =
  | 'ORDER_WAITING'
  | 'CREDITS_LOW'
  | 'CREDITS_EXHAUSTED'
  | 'AI_PHOTOS_DONE'
  | 'AI_PHOTOS_FAILED';

/** Who may see a notification: order takers, people who handle billing, or menu editors */
export type NotificationAudience = 'orders' | 'billing' | 'menu';

interface NewNotification {
  restaurantId: string;
  branchId?: string | null;
  type: NotificationType;
  audience: NotificationAudience;
  title: string;
  body: string;
  link: string;
  /** Also send it to the phones and browsers that turned on notifications */
  push?: boolean;
}

/** An order still not accepted after this long gets a reminder in the bell */
const WAITING_AFTER_MS = 3 * 60 * 1000;
/** Orders older than this are not reminded about (for example after a long downtime) */
const WAITING_UP_TO_MS = 2 * 60 * 60 * 1000;
const SWEEP_MS = 60 * 1000;
export const LOW_CREDITS = 20;

/**
 * The bell in the owner portal: things that need the owner's or staff's attention.
 * Stored per restaurant; each person's "last opened" time decides what is unread.
 */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: OrdersGateway,
    @Optional() private readonly push?: PushService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.remindWaitingOrders().catch(() => undefined), SWEEP_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------- Creating ----------

  async create(input: NewNotification) {
    const notification = await this.prisma.notification.create({
      data: {
        restaurantId: input.restaurantId,
        branchId: input.branchId || null,
        type: input.type,
        audience: input.audience,
        title: input.title.slice(0, 200),
        body: input.body.slice(0, 500),
        link: input.link,
      },
    });
    this.gateway.emitNotification(input.restaurantId, {
      id: notification.id,
      type: notification.type,
      audience: notification.audience,
      branchId: notification.branchId,
    });
    if (input.push && this.push?.enabled) {
      const userIds = await this.recipients(input.restaurantId, input.audience, input.branchId);
      await this.push
        .notifyUsers(userIds, { title: input.title, body: input.body, link: `/owner${input.link}`, tag: `${input.type}-${notification.id}` })
        .catch(() => undefined);
    }
    return notification;
  }

  /** After an order used one credit: warn once when the balance drops below the limit and again at zero */
  async creditsChanged(restaurantId: string, before: number, after: number) {
    if (before > 0 && after <= 0) {
      await this.create({
        restaurantId,
        type: 'CREDITS_EXHAUSTED',
        audience: 'billing',
        title: 'Credits used up',
        body: 'New orders now use backup orders. Top up to keep taking orders.',
        link: '/billing',
        push: true,
      });
    } else if (before >= LOW_CREDITS && after < LOW_CREDITS) {
      await this.create({
        restaurantId,
        type: 'CREDITS_LOW',
        audience: 'billing',
        title: 'Credits running low',
        body: `${after} credits left. Top up so orders are not interrupted.`,
        link: '/billing',
        push: true,
      });
    }
  }

  /** A request for AI dish photos finished */
  async aiPhotosFinished(restaurantId: string, done: number, failed: number) {
    if (done > 0) {
      await this.create({
        restaurantId,
        type: 'AI_PHOTOS_DONE',
        audience: 'menu',
        title: `${done} AI dish ${done === 1 ? 'photo' : 'photos'} ready`,
        body: failed > 0 ? `Added to your menu. ${failed} could not be made.` : 'Added to your menu.',
        link: '/menu',
        push: true,
      });
    } else if (failed > 0) {
      await this.create({
        restaurantId,
        type: 'AI_PHOTOS_FAILED',
        audience: 'menu',
        title: `${failed} AI dish ${failed === 1 ? 'photo' : 'photos'} could not be made`,
        body: 'Any credits were returned. You can try again from the Menu page.',
        link: '/menu',
      });
    }
  }

  /** Orders still waiting to be accepted after a few minutes */
  async remindWaitingOrders() {
    const now = Date.now();
    const waiting = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.PENDING,
        waitingNotifiedAt: null,
        createdAt: { lt: new Date(now - WAITING_AFTER_MS), gt: new Date(now - WAITING_UP_TO_MS) },
      },
      select: { id: true, orderNumber: true, restaurantId: true, branchId: true, tableNumber: true, customerName: true },
      take: 50,
    });
    for (const order of waiting) {
      // Claim it first, so two servers never remind twice
      const claimed = await this.prisma.order.updateMany({
        where: { id: order.id, waitingNotifiedAt: null },
        data: { waitingNotifiedAt: new Date() },
      });
      if (claimed.count !== 1) continue;
      const where = [order.tableNumber, order.customerName].filter(Boolean).join(' · ');
      await this.create({
        restaurantId: order.restaurantId,
        branchId: order.branchId,
        type: 'ORDER_WAITING',
        audience: 'orders',
        title: `Order #${order.orderNumber} is still waiting`,
        body: `${where ? `${where} · ` : ''}Not accepted for over 3 minutes.`,
        link: '/orders',
        push: true,
      });
    }
  }

  // ---------- Reading ----------

  async list(userId: string, restaurantId: string, limit = 30) {
    const access = await this.access(userId, restaurantId);
    const [items, seen] = await Promise.all([
      this.prisma.notification.findMany({
        where: { restaurantId, audience: { in: access.audiences }, ...this.branchFilter(access.branches) },
        orderBy: { createdAt: 'desc' },
        take: Math.min(Math.max(limit, 1), 50),
      }),
      this.prisma.notificationSeen.findUnique({ where: { userId_restaurantId: { userId, restaurantId } } }),
    ]);
    const seenAt = seen?.seenAt?.getTime() ?? 0;
    return {
      items: items.map((n) => ({ ...n, unread: n.createdAt.getTime() > seenAt })),
      unread: items.filter((n) => n.createdAt.getTime() > seenAt).length,
    };
  }

  async markSeen(userId: string, restaurantId: string) {
    await this.access(userId, restaurantId);
    await this.prisma.notificationSeen.upsert({
      where: { userId_restaurantId: { userId, restaurantId } },
      create: { userId, restaurantId, seenAt: new Date() },
      update: { seenAt: new Date() },
    });
    return { unread: 0 };
  }

  // ---------- Who sees what ----------

  /** Owner: everything. Staff: what their role covers, at the outlets they work at. */
  private async access(userId: string, restaurantId: string) {
    const restaurant = await this.prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
    if (!restaurant) throw new ForbiddenException('Restaurant not found.');
    if (restaurant.ownerId === userId) {
      return { audiences: ['orders', 'billing', 'menu'] as NotificationAudience[], branches: null as string[] | null };
    }
    const staff = await this.prisma.staffMember.findUnique({
      where: { restaurantId_userId: { restaurantId, userId } },
      select: { isActive: true, permissions: true, assignedBranches: true },
    });
    if (!staff?.isActive) throw new ForbiddenException('You do not have access to this restaurant.');
    const audiences = this.audiencesFor(staff.permissions as Record<string, any> | null);
    const branches = Array.isArray(staff.assignedBranches) ? (staff.assignedBranches as string[]) : [];
    return { audiences, branches: branches.length === 0 || branches.includes('ALL') ? null : branches };
  }

  private audiencesFor(perms: Record<string, any> | null): NotificationAudience[] {
    const list: NotificationAudience[] = [];
    if (perms?.pages?.orders || perms?.orders?.accept) list.push('orders');
    if (perms?.pages?.billing) list.push('billing');
    if (perms?.pages?.menu || perms?.menu?.edit) list.push('menu');
    return list;
  }

  /** Restaurant-wide notifications (no outlet) are for everyone in the audience */
  private branchFilter(branches: string[] | null) {
    return branches ? { OR: [{ branchId: null }, { branchId: { in: branches } }] } : {};
  }

  private async recipients(restaurantId: string, audience: NotificationAudience, branchId?: string | null) {
    const [restaurant, staff] = await Promise.all([
      this.prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } }),
      this.prisma.staffMember.findMany({
        where: { restaurantId, isActive: true },
        select: { userId: true, permissions: true, assignedBranches: true },
      }),
    ]);
    const ids = new Set<string>();
    if (restaurant?.ownerId) ids.add(restaurant.ownerId);
    for (const s of staff) {
      if (!this.audiencesFor(s.permissions as Record<string, any> | null).includes(audience)) continue;
      const branches = Array.isArray(s.assignedBranches) ? (s.assignedBranches as string[]) : [];
      if (branchId && branches.length && !branches.includes('ALL') && !branches.includes(branchId)) continue;
      ids.add(s.userId);
    }
    return [...ids];
  }
}
