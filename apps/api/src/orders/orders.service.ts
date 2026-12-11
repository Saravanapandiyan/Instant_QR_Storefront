import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateOrderDto,
  UpdateOrderStatusDto,
  UpdatePaymentStatusDto,
  UpdatePaymentSettingsDto,
  OwnerOrdersQueryDto,
} from './dto/order.dto';
import { OrderStatus, PaymentMethod, PaymentStatus, OrderType, Prisma } from '@prisma/client';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
import { verifyStorefrontSession } from '../common/crypto/qr-token.util';
import { OrdersGateway } from './orders.gateway';
import { PushService } from '../push/push.service';
import { NotificationsService } from '../notifications/notifications.service';

/** Orders the staff see by default when no date range is given */
const DEFAULT_ORDER_LIST_LIMIT = 200;
const MAX_ORDER_LIST_LIMIT = 500;

/** Lowest credit balance at which an order may still be accepted (grace buffer of 20 when enabled) */
export function minAllowedCreditBalance(creditConfig: unknown): number {
  return (creditConfig as Record<string, any> | null)?.enableGraceCredits !== false ? -20 : 0;
}

/**
 * Gives out the next order number of a restaurant in one statement, so two orders placed at the
 * same moment never share a number. Starts from the highest existing number the first time.
 */
export async function claimNextOrderNumber(
  tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
  restaurantId: string,
): Promise<number> {
  const rows = await tx.$queryRaw<{ lastOrderNumber: number }[]>`
    UPDATE "restaurants"
    SET "lastOrderNumber" = GREATEST(
      "lastOrderNumber",
      (SELECT COALESCE(MAX("orderNumber"), 0) FROM "orders" WHERE "restaurantId" = ${restaurantId})
    ) + 1
    WHERE "id" = ${restaurantId}
    RETURNING "lastOrderNumber"`;
  const next = Number(rows?.[0]?.lastOrderNumber);
  if (!Number.isInteger(next) || next < 1) throw new NotFoundException('Restaurant not found.');
  return next;
}

const ORDER_PUBLIC_INCLUDE = {
  items: {
    include: {
      product: { select: { id: true, name: true, imageUrl: true, translations: true } },
    },
  },
  branch: {
    select: { id: true, name: true, slug: true, currency: true, address: true, phone: true },
  },
  restaurant: {
    select: {
      id: true,
      name: true,
      slug: true,
      defaultCurrency: true,
      themeConfig: true,
      paymentConfig: true,
    },
  },
} satisfies Prisma.OrderInclude;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RestaurantAccessService,
    private readonly ordersGateway?: OrdersGateway,
    @Optional() private readonly push?: PushService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private calculateDistanceMeters(
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number,
  ): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371000; // Earth radius in meters
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  // 1. Customer: Place new order with Cash
  async createOrder(dto: CreateOrderDto, storefrontToken?: string) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Order must contain at least one item.');
    }

    // Verify signed storefront session token if provided (or required via env)
    if (storefrontToken) {
      const session = verifyStorefrontSession(storefrontToken);
      if (!session) {
        throw new BadRequestException('Your ordering session has expired. Please refresh or re-scan the QR code.');
      }
      if (session.s !== dto.branchSlug) {
        throw new BadRequestException('Storefront session does not match the selected branch.');
      }
      // Lock tableNumber server-side if the session came from a table QR code
      if (session.t && dto.orderType === OrderType.DINE_IN) {
        dto.tableNumber = session.t;
      }
    } else if (process.env.ENFORCE_STOREFRONT_TOKEN === 'true') {
      throw new BadRequestException('Missing storefront ordering session. Please open the menu from the QR code.');
    }

    // A retried "Place order" (slow network, double tap) returns the order already made.
    // Checked before the human check because its answer can only be used once.
    const clientRequestId = dto.clientRequestId?.trim() || undefined;
    if (clientRequestId) {
      const existing = await this.findOrderByClientRequestId(clientRequestId, dto.branchSlug);
      if (existing) return existing;
    }

    // Verify Cloudflare Turnstile invisible CAPTCHA to stop bot/script orders
    const hasConfiguredTurnstile = Boolean(
      process.env.TURNSTILE_SECRET_KEY &&
        process.env.TURNSTILE_SECRET_KEY !== '1x0000000000000000000000000000000AA',
    );
    if (hasConfiguredTurnstile && !dto.turnstileToken) {
      throw new BadRequestException('Human verification is required. Please wait a moment and try again.');
    }
    if (dto.turnstileToken) {
      const isHuman = await this.verifyTurnstile(dto.turnstileToken);
      if (!isHuman) {
        throw new BadRequestException('Human verification failed. Automated bots are not allowed.');
      }
    }

    // Resolve branch & restaurant
    const branch = await this.prisma.branch.findFirst({
      where: {
        slug: dto.branchSlug,
        isActive: true,
        isDeleted: false,
      },
      include: {
        restaurant: {
          select: {
            id: true,
            name: true,
            slug: true,
            isActive: true,
            defaultCurrency: true,
            creditBalance: true,
            paymentConfig: true,
          },
        },
      },
    });

    if (!branch || !branch.restaurant || !branch.restaurant.isActive) {
      throw new NotFoundException('Restaurant or branch storefront is currently not accepting orders.');
    }

    const creditSetting = await this.prisma.platformSetting.findUnique({
      where: { key: 'CREDIT_CONFIG' },
    });
    const enableGraceCredits =
      (creditSetting?.value as Record<string, any> | null)?.enableGraceCredits !== false;
    const minAllowedBalance = enableGraceCredits ? -20 : 0;

    if ((branch.restaurant.creditBalance ?? 0) <= minAllowedBalance) {
      throw new BadRequestException(
        'This restaurant is currently unable to accept new digital orders due to credit limit. Please place your order directly at the counter.',
      );
    }

    // Verify customer is within the branch's configured geofence radius
    if (branch.geofenceEnabled && branch.latitude != null && branch.longitude != null) {
      if (dto.customerLat == null || dto.customerLng == null) {
        throw new BadRequestException(
          'Location access is required to verify you are at the restaurant. Please enable location and try again.',
        );
      }
      const distanceMeters = this.calculateDistanceMeters(
        dto.customerLat,
        dto.customerLng,
        branch.latitude,
        branch.longitude,
      );
      const allowedRadius = branch.orderRadiusMeters ?? 100;
      if (distanceMeters > allowedRadius) {
        throw new BadRequestException(
          `You are ${Math.round(distanceMeters)}m away from ${branch.name}. Orders can only be placed within ${allowedRadius}m of the restaurant.`,
        );
      }
    }

    // The same dish may appear twice in a cart (for example with different notes)
    const productIds = [...new Set(dto.items.map((i) => i.productId))];

    // Fetch products (a dish in a hidden or deleted category cannot be ordered)
    const products = await this.prisma.product.findMany({
      where: {
        id: { in: productIds },
        restaurantId: branch.restaurantId,
        isDeleted: false,
        category: { isActive: true, isDeleted: false },
      },
      include: {
        branchProducts: {
          where: { branchId: branch.id },
        },
      },
    });

    if (products.length !== productIds.length) {
      throw new BadRequestException('One or more selected dishes are no longer available.');
    }

    // Map and calculate pricing
    let subtotal = 0;
    const orderItemsData = dto.items.map((cartItem) => {
      const product = products.find((p) => p.id === cartItem.productId)!;
      const bp = product.branchProducts?.[0];

      // Check branch-specific availability
      if (bp && (!bp.isAvailable || !bp.isEnabled)) {
        throw new BadRequestException(`Dish "${product.name}" is currently sold out at this outlet.`);
      }

      // Determine price (override or base)
      const unitPrice = bp?.priceOverride ? Number(bp.priceOverride) : Number(product.basePrice);
      const totalPrice = Math.round(unitPrice * cartItem.quantity * 100) / 100;
      subtotal += totalPrice;

      // Always store the restaurant's canonical/normal dish name so the kitchen, KDS, POS, and alert popups display as normal
      return {
        productId: product.id,
        productName: product.name,
        quantity: cartItem.quantity,
        unitPrice,
        totalPrice,
        notes: cartItem.notes || null,
      };
    });

    // Calculate taxes based on restaurant paymentConfig (defaults to 0% / inclusive unless explicitly configured)
    const paymentConfig = (branch.restaurant.paymentConfig as any) || {};
    const selectedMethod = dto.paymentMethod || PaymentMethod.CASH;
    if (selectedMethod === PaymentMethod.UPI && !paymentConfig.enableUpi) {
      throw new BadRequestException('UPI payment is not enabled for this restaurant.');
    }
    if (selectedMethod === PaymentMethod.CASH && paymentConfig.enableCash === false) {
      throw new BadRequestException('Cash on counter payment is not enabled for this restaurant.');
    }

    const enableTax = Boolean(paymentConfig.enableTax);
    const taxRate = enableTax && typeof paymentConfig.taxRate === 'number' && paymentConfig.taxRate > 0
      ? paymentConfig.taxRate
      : 0;

    subtotal = Math.round(subtotal * 100) / 100;
    const tax = taxRate > 0 ? Math.round(subtotal * (taxRate / 100) * 100) / 100 : 0;
    const totalAmount = Math.round((subtotal + tax) * 100) / 100;

    // Order number and order are made together: the number is claimed atomically per restaurant
    let order;
    try {
      order = await this.prisma.$transaction(async (tx) => {
        const orderNumber = await claimNextOrderNumber(tx, branch.restaurantId);
        return tx.order.create({
          data: {
            orderNumber,
            clientRequestId: clientRequestId ?? null,
        restaurantId: branch.restaurantId,
        branchId: branch.id,
        tableNumber: dto.tableNumber?.trim() || null,
        customerName: dto.customerName.trim(),
        customerPhone: dto.customerPhone.trim(),
        orderNotes: dto.orderNotes?.trim() || null,
        orderType: dto.orderType || OrderType.DINE_IN,
        status: OrderStatus.PENDING,
        paymentMethod: dto.paymentMethod || PaymentMethod.CASH,
        paymentStatus: PaymentStatus.PENDING,
        subtotal,
        tax,
        totalAmount,
        items: {
          create: orderItemsData,
        },
          },
          include: ORDER_PUBLIC_INCLUDE,
        });
      });
    } catch (err) {
      // Two identical requests at the same moment: the second one returns the first one's order
      if (
        clientRequestId &&
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const existing = await this.findOrderByClientRequestId(clientRequestId, dto.branchSlug);
        if (existing) return existing;
      }
      throw err;
    }

    this.ordersGateway?.emitOrderCreated(order);
    // Phones and browsers of the staff, even when the app is closed. Never blocks or fails the order.
    void this.push?.notifyNewOrder(order).catch(() => undefined);

    return {
      message:
        order.paymentMethod === PaymentMethod.UPI
          ? 'Order placed with UPI. Please complete payment using your UPI app or scan the QR code.'
          : 'Order placed successfully. Please proceed with payment at the counter.',
      order,
    };
  }

  /** The order made earlier by the same "Place order" request, in the same response shape */
  private async findOrderByClientRequestId(clientRequestId: string, branchSlug: string) {
    const order = await this.prisma.order.findUnique({
      where: { clientRequestId },
      include: ORDER_PUBLIC_INCLUDE,
    });
    if (!order) return null;
    // Another storefront's id: never hand out someone else's order
    if (order.branch?.slug !== branchSlug) {
      throw new ConflictException('Please try placing your order again.');
    }
    return {
      message:
        order.paymentMethod === PaymentMethod.UPI
          ? 'Order placed with UPI. Please complete payment using your UPI app or scan the QR code.'
          : 'Order placed successfully. Please proceed with payment at the counter.',
      order,
      isDuplicate: true,
    };
  }

  // 2. Customer: Get order details by ID for live order tracking
  async getOrderById(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                imageUrl: true,
                translations: true,
              },
            },
          },
        },
        branch: {
          select: {
            id: true,
            name: true,
            slug: true,
            currency: true,
            address: true,
            phone: true,
          },
        },
        restaurant: {
          select: {
            id: true,
            name: true,
            slug: true,
            logoUrl: true,
            defaultCurrency: true,
            themeConfig: true,
            paymentConfig: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Order not found.`);
    }

    return order;
  }

  // 3. Owner/Staff: Get orders for restaurant with filters
  /**
   * Overview totals worked out in the database (all time, and since `todayStart`), so the
   * dashboard figures are right however many orders there are. Same access rule as the list.
   * Cancelled orders are left out, as on the dashboard.
   */
  async getOwnerOrderSummary(
    restaurantId: string,
    userId: string,
    query: { branchId?: string; todayStart?: string },
  ) {
    const access = await this.access.assert(userId, restaurantId, 'orders.view');
    const where: Prisma.OrderWhereInput = { restaurantId, status: { not: OrderStatus.CANCELLED } };
    if (query.branchId && query.branchId !== 'ALL') {
      if (access.branches !== 'ALL' && !access.branches.includes(query.branchId)) {
        throw new ForbiddenException('You do not have access to this outlet');
      }
      where.branchId = query.branchId;
    } else if (access.branches !== 'ALL') {
      where.branchId = { in: access.branches };
    }
    const todayStart = query.todayStart ? new Date(query.todayStart) : null;
    const hasToday = Boolean(todayStart && !Number.isNaN(todayStart.getTime()));

    const group = (w: Prisma.OrderWhereInput) =>
      this.prisma.order.groupBy({
        by: ['orderType', 'paymentMethod', 'paymentStatus'],
        where: w,
        _count: { _all: true },
        _sum: { totalAmount: true },
      });
    const [all, today] = await Promise.all([
      group(where),
      hasToday ? group({ ...where, createdAt: { gte: todayStart! } }) : Promise.resolve([]),
    ]);

    const fold = (rows: Awaited<ReturnType<typeof group>>) => {
      const out = {
        count: 0,
        volume: 0,
        paidVolume: 0,
        dineInCount: 0,
        cashCount: 0,
        cashCollected: 0,
        onlineCount: 0,
        onlineCollected: 0,
      };
      for (const r of rows) {
        const n = r._count._all;
        const amount = Number(r._sum.totalAmount ?? 0);
        const paid = r.paymentStatus === PaymentStatus.PAID;
        const cash = (r.paymentMethod as string) === 'CASH' || (r.paymentMethod as string) === 'CASH_ON_COUNTER';
        out.count += n;
        out.volume += amount;
        if (paid) out.paidVolume += amount;
        if (r.orderType === OrderType.DINE_IN) out.dineInCount += n;
        if (cash) {
          out.cashCount += n;
          if (paid) out.cashCollected += amount;
        } else {
          out.onlineCount += n;
          if (paid) out.onlineCollected += amount;
        }
      }
      for (const k of ['volume', 'paidVolume', 'cashCollected', 'onlineCollected'] as const) {
        out[k] = Math.round(out[k] * 100) / 100;
      }
      return out;
    };
    return { allTime: fold(all), today: hasToday ? fold(today) : null };
  }

  async getOwnerOrders(restaurantId: string, userId: string, query?: OwnerOrdersQueryDto) {
    const access = await this.access.assert(userId, restaurantId, 'orders.view');
    const staffAssignedBranches = access.branches === 'ALL' ? null : access.branches;

    const baseWhere: Prisma.OrderWhereInput = { restaurantId };

    if (query?.branchId && query.branchId !== 'ALL') {
      if (staffAssignedBranches && !staffAssignedBranches.includes(query.branchId)) {
        throw new ForbiddenException('You do not have access to this outlet');
      }
      baseWhere.branchId = query.branchId;
    } else if (staffAssignedBranches) {
      baseWhere.branchId = { in: staffAssignedBranches };
    }

    let hasDateRange = false;
    if (query?.startDate || query?.endDate) {
      const dateFilter: { gte?: Date; lte?: Date } = {};
      if (query.startDate) {
        const parsedStart = new Date(query.startDate);
        if (!Number.isNaN(parsedStart.getTime())) {
          dateFilter.gte = parsedStart;
        }
      }
      if (query.endDate) {
        const parsedEnd = new Date(query.endDate);
        if (!Number.isNaN(parsedEnd.getTime())) {
          dateFilter.lte = parsedEnd;
        }
      }
      if (dateFilter.gte || dateFilter.lte) {
        baseWhere.createdAt = dateFilter;
        hasDateRange = true;
      }
    }

    const where: Prisma.OrderWhereInput = { ...baseWhere };

    const statuses = (query?.statuses || '')
      .split(',')
      .map((v) => v.trim())
      .filter((v): v is OrderStatus => (Object.values(OrderStatus) as string[]).includes(v));
    if (statuses.length > 0) {
      where.status = { in: [...new Set(statuses)] };
    } else if (query?.status && query.status !== 'ALL') {
      if (query.status === OrderStatus.PREPARING) {
        where.status = { in: [OrderStatus.CONFIRMED, OrderStatus.PREPARING] };
      } else if (Object.values(OrderStatus).includes(query.status as OrderStatus)) {
        where.status = query.status as OrderStatus;
      }
    }

    // Newest first, never unbounded: 200 by default, up to 500 when asked (or for a date range)
    const take = Math.min(
      MAX_ORDER_LIST_LIMIT,
      Math.max(1, Number(query?.limit) || (hasDateRange ? MAX_ORDER_LIST_LIMIT : DEFAULT_ORDER_LIST_LIMIT)),
    );

    // Counts for tabs
    const [
      allCount,
      pendingCount,
      preparingCount,
      readyCount,
      completedCount,
      cancelledCount,
      orders,
    ] = await Promise.all([
      this.prisma.order.count({ where: baseWhere }),
      this.prisma.order.count({ where: { ...baseWhere, status: OrderStatus.PENDING } }),
      this.prisma.order.count({ where: { ...baseWhere, status: { in: [OrderStatus.CONFIRMED, OrderStatus.PREPARING] } } }),
      this.prisma.order.count({ where: { ...baseWhere, status: OrderStatus.READY } }),
      this.prisma.order.count({ where: { ...baseWhere, status: OrderStatus.COMPLETED } }),
      this.prisma.order.count({ where: { ...baseWhere, status: OrderStatus.CANCELLED } }),
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  imageUrl: true,
                },
              },
            },
          },
          branch: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      }),
    ]);

    return {
      counts: {
        all: allCount,
        pending: pendingCount,
        preparing: preparingCount,
        ready: readyCount,
        completed: completedCount,
        cancelled: cancelledCount,
      },
      orders,
      limit: take,
    };
  }

  // 3.1 TV Ready Board (wall displays / pickup TV): signed-in members of the restaurant only
  async getTvBoardOrders(targetId: string, user: { id: string; role?: string | null }) {
    let restaurantId: string | null = null;
    let branchId: string | null = null;
    let restaurantName = 'Kitchen';
    let branchName = 'Main Counter';

    // 1. Try finding as Branch
    const branch = await this.prisma.branch.findFirst({
      where: {
        OR: [{ id: targetId }, { slug: targetId }],
        isDeleted: false,
      },
      include: {
        restaurant: {
          select: { id: true, name: true, slug: true, logoUrl: true },
        },
      },
    });

    if (branch) {
      restaurantId = branch.restaurantId;
      branchId = branch.id;
      restaurantName = branch.restaurant?.name || 'Restaurant';
      branchName = branch.name;
    } else {
      // 2. Try finding as Restaurant directly
      const restaurant = await this.prisma.restaurant.findUnique({
        where: { id: targetId },
        select: { id: true, name: true, slug: true, logoUrl: true },
      });
      if (restaurant) {
        restaurantId = restaurant.id;
        restaurantName = restaurant.name;
      }
    }

    if (!restaurantId) {
      throw new NotFoundException('Branch or Restaurant not found for TV board.');
    }

    const access = await this.access.assert(user, restaurantId, 'member', branchId);

    const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000);
    const whereClause: Prisma.OrderWhereInput = {
      restaurantId,
      status: { in: [OrderStatus.CONFIRMED, OrderStatus.PREPARING, OrderStatus.READY] },
      createdAt: { gte: twelveHoursAgo },
    };

    if (branchId) {
      whereClause.branchId = branchId;
    } else if (access.branches !== 'ALL') {
      whereClause.branchId = { in: access.branches };
    }

    const orders = await this.prisma.order.findMany({
      where: whereClause,
      select: {
        id: true,
        orderNumber: true,
        orderType: true,
        tableNumber: true,
        customerName: true,
        status: true,
        prepTimeMinutes: true,
        prepStartedAt: true,
        estimatedReadyAt: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });

    return {
      restaurantName,
      branchName,
      restaurantId,
      branchId,
      orders,
    };
  }

  // 4. Owner: Update order status (Accept, Prep, Ready, Complete, Cancel)
  async updateOrderStatus(
    orderId: string,
    userId: string,
    dto: UpdateOrderStatusDto,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { restaurant: true },
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }

    // Same permissions as before, now also limited to the staff member's outlets
    await this.access.assert(
      userId,
      order.restaurantId,
      dto.status === OrderStatus.CANCELLED ? 'orders.cancel' : 'orders.accept',
      order.branchId,
    );

    const updateData: Prisma.OrderUncheckedUpdateManyInput = {
      status: dto.status,
    };

    if (dto.status === OrderStatus.CANCELLED) {
      updateData.cancelReason = dto.cancelReason || 'Cancelled by restaurant';
      updateData.cancelledAt = new Date();
    } else if (dto.status === OrderStatus.CONFIRMED || dto.status === OrderStatus.PREPARING) {
      const now = new Date();
      const prepMinutes = dto.prepTimeMinutes || order.prepTimeMinutes || 15;
      updateData.prepTimeMinutes = prepMinutes;
      if (!order.prepStartedAt) {
        updateData.prepStartedAt = now;
      }
      updateData.estimatedReadyAt = new Date(now.getTime() + prepMinutes * 60 * 1000);
      // If staff specified paymentStatus, apply it; otherwise auto-mark payment as PAID when staff accepts/confirms order
      // A payment that was already collected is never turned back into unpaid
      if (dto.paymentStatus && !(order.paymentStatus === PaymentStatus.PAID && dto.paymentStatus !== PaymentStatus.PAID)) {
        updateData.paymentStatus = dto.paymentStatus;
      } else if (order.status === OrderStatus.PENDING || order.paymentStatus === PaymentStatus.PENDING) {
        updateData.paymentStatus = PaymentStatus.PAID;
      }
    }

    const chargesCredit =
      (dto.status === OrderStatus.CONFIRMED || dto.status === OrderStatus.PREPARING) &&
      order.status === OrderStatus.PENDING;

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.claimOrderStatus(tx, orderId, order.status, updateData);

      // Atomic 1-credit deduction on order acceptance / kitchen prep
      if (chargesCredit) {
        await this.chargeOrderCredit(tx, order.restaurantId, order.id);
      }

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  imageUrl: true,
                },
              },
            },
          },
          branch: {
            select: {
              id: true,
              name: true,
              slug: true,
              currency: true,
              address: true,
              phone: true,
            },
          },
          restaurant: {
            select: {
              id: true,
              name: true,
              slug: true,
              logoUrl: true,
              defaultCurrency: true,
              creditBalance: true,
            },
          },
        },
      });
    });

    this.ordersGateway?.emitOrderUpdated(updated);
    // Kitchen hears about accepted orders; the customer hears when it is ready or cancelled
    if (chargesCredit) {
      void this.push?.notifyKitchen(updated).catch(() => undefined);
    }
    void this.push?.notifyCustomer(updated).catch(() => undefined);
    // Bell: warn when credits run low or run out
    const balanceBefore = Number((order.restaurant as any)?.creditBalance ?? NaN);
    const balanceAfter = Number((updated as any)?.restaurant?.creditBalance ?? NaN);
    if (Number.isFinite(balanceBefore) && Number.isFinite(balanceAfter) && balanceAfter < balanceBefore) {
      void this.notifications?.creditsChanged(order.restaurantId, balanceBefore, balanceAfter).catch(() => undefined);
    }

    return {
      message: `Order #${updated.orderNumber} status updated to ${dto.status}.`,
      order: updated,
    };
  }

  /**
   * Writes the change only if the order is still in the status that was read, so two staff
   * pressing "Accept" at the same moment cannot both go through (and both pay a credit).
   */
  async claimOrderStatus(
    tx: Pick<Prisma.TransactionClient, 'order'>,
    orderId: string,
    readStatus: OrderStatus,
    data: Prisma.OrderUncheckedUpdateManyInput,
  ) {
    const claimed = await tx.order.updateMany({ where: { id: orderId, status: readStatus }, data });
    if (claimed.count !== 1) {
      throw new ConflictException('This order was already updated');
    }
  }

  /** Takes one credit for an accepted order, once per order, never below the allowed minimum */
  async chargeOrderCredit(
    tx: Pick<Prisma.TransactionClient, 'creditLedger' | 'restaurant' | 'platformSetting'>,
    restaurantId: string,
    orderId: string,
  ) {
    const idempotencyKey = `ORDER_CONFIRMED:${orderId}`;
    const existingDebit = await tx.creditLedger.findFirst({
      where: {
        restaurantId,
        OR: [{ idempotencyKey }, { refId: orderId, reason: 'ORDER_CONFIRMED' }],
      },
      select: { id: true },
    });
    if (existingDebit) return;

    const creditSetting = await tx.platformSetting.findUnique({ where: { key: 'CREDIT_CONFIG' } });
    const minAllowedBalance = minAllowedCreditBalance(creditSetting?.value);

    // Grace buffer rule: up to 20 orders allowed after balance hits 0 when enabled.
    // The floor is part of the update itself, so parallel accepts cannot pass it.
    const debited = await tx.restaurant.updateMany({
      where: { id: restaurantId, creditBalance: { gt: minAllowedBalance } },
      data: { creditBalance: { decrement: 1 } },
    });
    if (debited.count !== 1) {
      throw new BadRequestException(
        minAllowedBalance < 0
          ? `Credit balance exhausted (-20 grace buffer orders used). Please top up credits to accept new orders.`
          : `Credit balance exhausted. Please top up credits to accept new orders.`,
      );
    }

    const rest = await tx.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { creditBalance: true },
    });

    await tx.creditLedger.create({
      data: {
        restaurantId,
        delta: -1,
        reason: 'ORDER_CONFIRMED',
        refId: orderId,
        idempotencyKey,
        balanceAfter: rest.creditBalance,
      },
    });
  }

  // 5. Owner: Update payment status (Mark Cash Paid)
  async updatePaymentStatus(
    orderId: string,
    userId: string,
    dto: UpdatePaymentStatusDto,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, restaurantId: true, branchId: true, paymentStatus: true },
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }

    await this.access.assert(userId, order.restaurantId, 'orders.collectCash', order.branchId);

    if (order.paymentStatus === PaymentStatus.PAID && dto.paymentStatus !== PaymentStatus.PAID) {
      throw new BadRequestException('A paid order cannot be changed back to unpaid.');
    }

    // A paid order is never turned back into unpaid, even when two requests cross
    const changed = await this.prisma.order.updateMany({
      where: {
        id: orderId,
        ...(dto.paymentStatus !== PaymentStatus.PAID ? { paymentStatus: { not: PaymentStatus.PAID } } : {}),
      },
      data: { paymentStatus: dto.paymentStatus },
    });
    if (changed.count !== 1) {
      throw new ConflictException('This order was already updated');
    }

    const updated = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                imageUrl: true,
                translations: true,
              },
            },
          },
        },
        branch: { select: { id: true, name: true } },
      },
    });

    this.ordersGateway?.emitOrderUpdated(updated);

    return {
      message: `Payment status for Order #${updated.orderNumber} updated to ${dto.paymentStatus}.`,
      order: updated,
    };
  }

  // 6. Owner/Staff: Get payment settings for restaurant
  async getPaymentSettings(restaurantId: string, userId: string) {
    await this.access.assert(userId, restaurantId, 'payments.view');
    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: {
        id: true,
        name: true,
        paymentConfig: true,
      },
    });

    const config = (restaurant.paymentConfig as any) || {};

    return {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      enableCash: config.enableCash !== false, // default true
      enableUpi: Boolean(config.enableUpi),
      upiId: config.upiId || '',
      upiName: config.upiName || restaurant.name || '',
      upiType: config.upiType === 'PERSONAL' || config.upiType === 'MERCHANT' ? config.upiType : '',
      enableTax: Boolean(config.enableTax),
      taxRate: typeof config.taxRate === 'number' ? config.taxRate : 0,
      gstNumber: config.gstNumber || '',
    };
  }

  // 7. Owner/Staff: Update payment and tax settings
  async updatePaymentSettings(
    restaurantId: string,
    userId: string,
    dto: UpdatePaymentSettingsDto,
  ) {
    await this.access.assert(userId, restaurantId, 'payments.manage');
    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { name: true, paymentConfig: true },
    });

    const enableCash = Boolean(dto.enableCash);
    const enableUpi = Boolean(dto.enableUpi);
    if (!enableCash && !enableUpi) {
      throw new BadRequestException('Keep at least one way to pay');
    }

    const rawRate = Number(dto.taxRate ?? 0);
    const taxRate = Number.isFinite(rawRate) ? Math.round(Math.min(100, Math.max(0, rawRate)) * 100) / 100 : 0;

    const currentConfig = (restaurant.paymentConfig as any) || {};
    const newConfig = {
      ...currentConfig,
      enableCash,
      enableUpi,
      upiId: dto.upiId?.trim() || '',
      upiName: dto.upiName?.trim() || restaurant.name || '',
      // An older app that does not send it keeps the saved choice
      upiType: dto.upiType !== undefined ? dto.upiType : currentConfig.upiType || '',
      enableTax: Boolean(dto.enableTax),
      taxRate,
      gstNumber: dto.gstNumber?.trim() || '',
    };

    await this.prisma.restaurant.update({
      where: { id: restaurantId },
      data: { paymentConfig: newConfig },
    });

    return {
      message: 'Payment and tax settings saved successfully.',
      enableCash: newConfig.enableCash,
      enableUpi: newConfig.enableUpi,
      upiId: newConfig.upiId,
      upiName: newConfig.upiName,
      upiType: newConfig.upiType,
      enableTax: newConfig.enableTax,
      taxRate: newConfig.taxRate,
      gstNumber: newConfig.gstNumber,
    };
  }

  /**
   * Cloudflare Turnstile check. A wrong or reused answer is refused. Only when Cloudflare itself
   * cannot be reached (time-out, network failure, Cloudflare error) is the order let through.
   */
  private async verifyTurnstile(token: string): Promise<boolean> {
    const secretKey =
      process.env.TURNSTILE_SECRET_KEY || '1x0000000000000000000000000000000AA'; // Cloudflare official testing secret
    const formData = new URLSearchParams();
    formData.append('secret', secretKey);
    formData.append('response', token);

    let res: Response;
    try {
      res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString(),
        signal: AbortSignal.timeout(5000),
      });
    } catch (err: any) {
      this.logger.warn(`Turnstile could not be reached (${err?.name || 'error'}); order allowed without the check`);
      return true;
    }

    if (res.status >= 500) {
      this.logger.warn(`Turnstile answered ${res.status}; order allowed without the check`);
      return true;
    }

    try {
      const data: any = await res.json();
      return data?.success === true;
    } catch {
      return false;
    }
  }
}
