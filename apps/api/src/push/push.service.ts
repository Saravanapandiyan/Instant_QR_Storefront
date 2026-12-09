import { Injectable, Logger, NotFoundException, BadRequestException, OnModuleInit } from '@nestjs/common';
import { readFileSync } from 'fs';
import { initializeApp, cert, getApps, type App } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** What a push message carries. Everything is text because FCM data values must be strings. */
interface PushPayload {
  title: string;
  body: string;
  /** Page to open when the notification is tapped (same site only) */
  link: string;
  /** Notifications with the same tag replace each other instead of piling up */
  tag: string;
  /** 'staff' or 'customer', so the page can react (for example play the order sound) */
  audience: 'staff' | 'customer';
  /** Picture shown in the notification (the restaurant's logo); the app icon when empty */
  icon?: string;
  /** Staff alerts: the restaurant the order belongs to, so an open app showing another restaurant still gets a notification */
  restaurantId?: string;
}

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
  branch?: { name?: string | null } | null;
  restaurant?: { name?: string | null; logoUrl?: string | null } | null;
}

const APP_NAME = 'instadine-push';
const MAX_WATCHES_PER_ORDER = 5;
/** FCM answers that mean the browser token is gone for good */
const DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

/**
 * Push notifications through Firebase Cloud Messaging.
 * - Owners and staff: "New order" on the outlets they work at, even when the app is closed.
 * - Customers: "Your order is ready" for the order they asked about.
 *
 * The service account key is read from the file named in FIREBASE_SERVICE_ACCOUNT_PATH.
 * Its contents are never logged or sent anywhere. Without it, push is simply off.
 */
@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger(PushService.name);
  private messaging: Messaging | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
    if (!path) {
      this.logger.log('Push notifications are off (FIREBASE_SERVICE_ACCOUNT_PATH is not set).');
      return;
    }
    try {
      const account = JSON.parse(readFileSync(path, 'utf8'));
      const app: App =
        getApps().find((a) => a.name === APP_NAME) || initializeApp({ credential: cert(account) }, APP_NAME);
      this.messaging = getMessaging(app);
      this.logger.log(`Push notifications are on (Firebase project ${account.project_id}).`);
    } catch {
      // Deliberately no error details: they could include parts of the key file
      this.logger.error('Push notifications are off: the Firebase service account file could not be read.');
    }
  }

  get enabled() {
    return Boolean(this.messaging);
  }

  // ---------- Devices ----------

  /** Remember this browser for the signed-in owner or staff member */
  async registerStaffDevice(userId: string, token: string, userAgent?: string) {
    const clean = this.cleanToken(token);
    await this.prisma.pushDevice.upsert({
      where: { token: clean },
      create: { userId, token: clean, userAgent: userAgent?.slice(0, 300) },
      // A browser belongs to whoever signed in last
      update: { userId, userAgent: userAgent?.slice(0, 300), lastSeenAt: new Date() },
    });
    return { enabled: this.enabled };
  }

  async removeStaffDevice(userId: string, token: string) {
    await this.prisma.pushDevice.deleteMany({ where: { userId, token: this.cleanToken(token) } });
    return { removed: true };
  }

  /**
   * Forget this browser without a login (for example a shared tablet whose session ran out).
   * The FCM token itself is the proof: only that browser knows it.
   */
  async removeDeviceByToken(token: string) {
    await this.prisma.pushDevice.deleteMany({ where: { token: this.cleanToken(token) } });
    return { removed: true };
  }

  /** A customer's browser asks to hear about one order */
  async watchOrder(orderId: string, token: string, link?: string) {
    const clean = this.cleanToken(token);
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, select: { id: true, status: true } });
    if (!order) throw new NotFoundException('Order not found.');
    if (order.status === OrderStatus.COMPLETED || order.status === OrderStatus.CANCELLED) {
      return { watching: false, message: 'This order is already finished.' };
    }
    const existing = await this.prisma.orderPushWatch.count({ where: { orderId } });
    if (existing >= MAX_WATCHES_PER_ORDER) {
      throw new BadRequestException('Too many devices are already waiting for this order.');
    }
    const safeLink = this.safeLink(link);
    await this.prisma.orderPushWatch.upsert({
      where: { orderId_token: { orderId, token: clean } },
      create: { orderId, token: clean, link: safeLink },
      update: { link: safeLink },
    });
    return { watching: true, enabled: this.enabled };
  }

  // ---------- Order events ----------

  /** A customer placed an order: tell the owner and staff who take orders at that outlet */
  async notifyNewOrder(order: OrderForPush) {
    if (!this.messaging) return;
    const userIds = await this.recipients(order, (perms) => Boolean(perms?.pages?.orders || perms?.orders?.accept));
    const where = [order.tableNumber, order.restaurant?.name, order.branch?.name].filter(Boolean).join(' · ');
    const count = Array.isArray(order.items) ? order.items.length : 0;
    await this.sendToUsers(userIds, {
      title: `New order #${order.orderNumber}`,
      body: [where, count ? `${count} item${count === 1 ? '' : 's'}` : null, 'Tap to open Live Orders'].filter(Boolean).join(' · '),
      link: '/owner/orders',
      restaurantId: order.restaurantId,
      tag: `order-${order.id}`,
      audience: 'staff',
    });
  }

  /** The order was accepted: tell kitchen staff, who do not see the order queue */
  async notifyKitchen(order: OrderForPush) {
    if (!this.messaging) return;
    const userIds = await this.recipients(
      order,
      (perms) => Boolean(perms?.pages?.kds) && !perms?.pages?.orders,
      false,
    );
    await this.sendToUsers(userIds, {
      title: `Cook order #${order.orderNumber}`,
      body: [order.tableNumber, order.branch?.name, 'Tap to open the kitchen screen'].filter(Boolean).join(' · '),
      link: '/owner/kds',
      restaurantId: order.restaurantId,
      tag: `kitchen-${order.id}`,
      audience: 'staff',
    });
  }

  /** Tell the customer when their order is ready or was cancelled */
  async notifyCustomer(order: OrderForPush) {
    if (!this.messaging) return;
    const status = order.status;
    if (status !== OrderStatus.READY && status !== OrderStatus.CANCELLED) {
      if (status === OrderStatus.COMPLETED) await this.prisma.orderPushWatch.deleteMany({ where: { orderId: order.id } });
      return;
    }
    const watches = await this.prisma.orderPushWatch.findMany({ where: { orderId: order.id } });
    if (!watches.length) return;
    const ready = status === OrderStatus.READY;
    const n = order.orderNumber;
    const restaurantName = order.restaurant?.name?.trim();
    const payload = (link: string | null): PushPayload => ({
      // The restaurant's name is the title, so the customer knows at once who it is from
      title: restaurantName || (ready ? `Your order #${n} is ready` : `Order #${n} was cancelled`),
      body: ready
        ? `Your order #${n} is ready. ${order.orderType === 'DINE_IN' ? 'It is on its way to your table.' : 'Please collect it at the counter.'}`
        : `Order #${n} was cancelled. ${order.cancelReason || 'Please speak to the restaurant staff.'}`,
      link: link || '/',
      tag: `order-${order.id}`,
      audience: 'customer',
      icon: this.safeIcon(order.restaurant?.logoUrl),
    });
    // Each watch may open a different page, so send them one by one (there are at most a few)
    const dead: string[] = [];
    for (const w of watches) {
      dead.push(...(await this.send([w.token], payload(w.link))));
    }
    if (dead.length) await this.prisma.orderPushWatch.deleteMany({ where: { orderId: order.id, token: { in: dead } } });
    if (!ready) await this.prisma.orderPushWatch.deleteMany({ where: { orderId: order.id } });
  }

  // ---------- Helpers ----------

  /** Owner of the restaurant plus active staff at the order's outlet whose permissions match */
  private async recipients(
    order: OrderForPush,
    wants: (perms: Record<string, any> | null) => boolean,
    includeOwner = true,
  ): Promise<string[]> {
    const [restaurant, staff] = await Promise.all([
      this.prisma.restaurant.findUnique({ where: { id: order.restaurantId }, select: { ownerId: true } }),
      this.prisma.staffMember.findMany({
        where: { restaurantId: order.restaurantId, isActive: true },
        select: { userId: true, permissions: true, assignedBranches: true },
      }),
    ]);
    const ids = new Set<string>();
    if (includeOwner && restaurant?.ownerId) ids.add(restaurant.ownerId);
    for (const s of staff) {
      const branches = Array.isArray(s.assignedBranches) ? (s.assignedBranches as string[]) : [];
      const atThisOutlet = branches.length === 0 || branches.includes('ALL') || branches.includes(order.branchId);
      if (atThisOutlet && wants(s.permissions as Record<string, any> | null)) ids.add(s.userId);
    }
    return [...ids];
  }

  /** For other services (the bell notifications): send to these people's browsers */
  async notifyUsers(userIds: string[], payload: { title: string; body: string; link: string; tag: string }) {
    if (!this.messaging) return;
    await this.sendToUsers(userIds, { ...payload, audience: 'staff' });
  }

  private async sendToUsers(userIds: string[], payload: PushPayload) {
    if (!userIds.length) return;
    const devices = await this.prisma.pushDevice.findMany({ where: { userId: { in: userIds } }, select: { token: true } });
    const dead = await this.send(
      devices.map((d) => d.token),
      payload,
    );
    if (dead.length) await this.prisma.pushDevice.deleteMany({ where: { token: { in: dead } } });
  }

  /** Sends one message to many browsers. Returns the tokens that no longer work. */
  private async send(tokens: string[], payload: PushPayload): Promise<string[]> {
    if (!this.messaging || !tokens.length) return [];
    const dead: string[] = [];
    // FCM accepts up to 500 tokens per call
    for (let i = 0; i < tokens.length; i += 500) {
      const batch = tokens.slice(i, i + 500);
      try {
        const res = await this.messaging.sendEachForMulticast({
          tokens: batch,
          // Data only: our own service worker decides how to show it (and skips it when the app is open)
          // FCM data values must be strings: leave out empty ones
          data: Object.fromEntries(Object.entries(payload).filter(([, v]) => typeof v === 'string' && v !== '')) as Record<string, string>,
          webpush: { headers: { Urgency: 'high', TTL: '3600' } },
        });
        res.responses.forEach((r, idx) => {
          if (!r.success && r.error && DEAD_TOKEN_CODES.has(r.error.code)) dead.push(batch[idx]);
        });
        if (res.failureCount > dead.length) {
          this.logger.warn(`Push: ${res.failureCount - dead.length} of ${batch.length} messages could not be delivered.`);
        }
      } catch (err: any) {
        this.logger.warn(`Push: sending failed (${err?.code || 'unknown error'}).`);
      }
    }
    return dead;
  }

  private cleanToken(token: string) {
    const clean = String(token || '').trim();
    if (clean.length < 20 || clean.length > 4096 || /\s/.test(clean)) {
      throw new BadRequestException('Invalid notification token.');
    }
    return clean;
  }

  /** A logo picture for the notification: our own uploads or an https address */
  private safeIcon(url?: string | null) {
    const clean = String(url || '').trim();
    if (!clean || clean.length > 1000) return undefined;
    if (clean.startsWith('/') && !clean.startsWith('//')) return clean;
    return /^https:\/\//i.test(clean) ? clean : undefined;
  }

  /** Only paths on our own site, so a notification can never send someone elsewhere */
  private safeLink(link?: string) {
    if (!link) return null;
    const clean = String(link).trim().slice(0, 500);
    return clean.startsWith('/') && !clean.startsWith('//') && !clean.includes('\\') ? clean : null;
  }
}
