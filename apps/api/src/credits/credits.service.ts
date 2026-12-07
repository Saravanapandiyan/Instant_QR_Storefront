import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import Stripe from 'stripe';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCheckoutDto, PurchasePackDto } from './dto/purchase-pack.dto';
import { AdjustCreditsDto } from './dto/adjust-credits.dto';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
import { openStripeSecrets } from '../admin/stripe-secrets.util';

type PackPrice = { priceInr: unknown; priceUsd: unknown };

/** Amount in the smallest unit (paise / cents) for each currency the pack is priced in */
export function packAmounts(pack: PackPrice): Record<string, number> {
  const out: Record<string, number> = {};
  const inr = Math.round(Number(pack.priceInr || 0) * 100);
  const usd = Math.round(Number(pack.priceUsd || 0) * 100);
  if (Number.isFinite(inr) && inr > 0) out.inr = inr;
  if (Number.isFinite(usd) && usd > 0) out.usd = usd;
  return out;
}

/** True only when a Stripe session was paid in full, in a currency and amount that match the pack */
export function sessionMatchesPack(
  session: Pick<Stripe.Checkout.Session, 'payment_status' | 'amount_total' | 'currency'>,
  pack: PackPrice,
): boolean {
  if (session.payment_status !== 'paid') return false;
  const currency = String(session.currency || '').toLowerCase();
  const expected = packAmounts(pack)[currency];
  return Boolean(expected) && session.amount_total === expected;
}

@Injectable()
export class CreditsService {
  private readonly logger = new Logger(CreditsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RestaurantAccessService,
  ) {}

  /** The user must be a member (owner, active staff or super admin) of the restaurant */
  private async verifyRestaurantAccess(restaurantId: string, userId: string) {
    await this.access.assert(userId, restaurantId, 'member');
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, name: true, creditBalance: true },
    });
    if (!restaurant) throw new NotFoundException('Restaurant not found');
    return restaurant;
  }

  /**
   * 1. Get real-time credit balance and grace buffer metrics
   */
  async getBalance(restaurantId: string, userId: string) {
    const [restaurant, creditSetting] = await Promise.all([
      this.verifyRestaurantAccess(restaurantId, userId),
      this.prisma.platformSetting.findUnique({ where: { key: 'CREDIT_CONFIG' } }),
    ]);

    const enableGraceCredits =
      (creditSetting?.value as Record<string, any> | null)?.enableGraceCredits !== false;
    const balance = restaurant.creditBalance;

    const isGraceMode = enableGraceCredits && balance < 0;
    const graceOrdersUsed = isGraceMode ? Math.abs(balance) : 0;
    const graceOrdersRemaining = enableGraceCredits
      ? isGraceMode
        ? Math.max(0, 20 + balance)
        : 20
      : 0;
    const isExhausted = enableGraceCredits ? balance <= -20 : balance <= 0;
    const isLowCredit = balance < 20 && balance > 0;

    return {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      creditBalance: balance,
      enableGraceCredits,
      isGraceMode,
      graceOrdersUsed,
      graceOrdersRemaining,
      isExhausted,
      isLowCredit,
    };
  }

  /**
   * 2. Append-only Transaction Ledger Audit Trail
   */
  async getLedger(restaurantId: string, userId: string, limit = 50, page = 1) {
    await this.verifyRestaurantAccess(restaurantId, userId);

    const take = Math.min(100, Math.max(1, limit));
    const skip = (Math.max(1, page) - 1) * take;

    const [entries, total] = await Promise.all([
      this.prisma.creditLedger.findMany({
        where: { restaurantId },
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      this.prisma.creditLedger.count({
        where: { restaurantId },
      }),
    ]);

    return {
      entries,
      total,
      page,
      limit: take,
      totalPages: Math.ceil(total / take),
    };
  }

  /** Stripe config with secrets decrypted (server-side only, never returned) */
  private async loadStripeConfig(): Promise<Record<string, any> | null> {
    const setting = await this.prisma.platformSetting.findUnique({
      where: { key: 'STRIPE_CONFIG' },
    });
    const value = setting?.value as Record<string, any> | null;
    return value ? openStripeSecrets(value) : null;
  }

  /**
   * Helper: Retrieve Stripe client with configuration from platform settings
   */
  private async getStripeClient(): Promise<{
    stripe: Stripe;
    config: {
      mode: 'test' | 'live';
      defaultCurrency: string;
      isActive: boolean;
      webhookSecret: string;
    };
  }> {
    const config = await this.loadStripeConfig();

    if (!config || !config.isActive) {
      throw new BadRequestException('Online payments are turned off. Please contact support.');
    }

    const mode = config.mode === 'live' ? 'live' : 'test';
    const activeSecretKey = String((mode === 'live' ? config.liveSecretKey : config.testSecretKey) || '').trim();

    if (!activeSecretKey) {
      throw new BadRequestException('Online payments are not set up yet. Please contact support.');
    }

    try {
      const stripe = new Stripe(activeSecretKey, {
        apiVersion: '2023-10-16' as any,
      });
      return {
        stripe,
        config: {
          mode,
          defaultCurrency: config.defaultCurrency || 'INR',
          isActive: Boolean(config.isActive),
          webhookSecret: String((mode === 'live' ? config.liveWebhookSecret : config.testWebhookSecret) || '').trim(),
        },
      };
    } catch {
      throw new BadRequestException('Online payments are not available right now. Please try again later.');
    }
  }

  /**
   * Where Stripe sends the owner back: the billing page the app asked for when it is on the same
   * origin as the request, otherwise the owner app's billing page on that origin.
   */
  resolveReturnUrl(returnUrl: string | undefined, origin: string | undefined): string {
    const base = (origin && /^https?:\/\//i.test(origin) ? origin : 'http://localhost:5173').replace(/\/+$/, '');
    if (returnUrl && origin) {
      try {
        const url = new URL(returnUrl);
        if (url.origin === origin.replace(/\/+$/, '')) {
          url.search = '';
          url.hash = '';
          return url.toString();
        }
      } catch {
        // fall through to the default page
      }
    }
    return `${base}/owner/billing`;
  }

  /**
   * 3. Create a Real Stripe Checkout Session for Pack Top-Up
   */
  async createStripeCheckoutSession(
    dto: Pick<CreateCheckoutDto, 'restaurantId' | 'packId' | 'currency'>,
    userId: string,
    returnUrl: string,
  ): Promise<{ checkoutUrl: string; sessionId: string }> {
    const restaurant = await this.verifyRestaurantAccess(dto.restaurantId, userId);

    const pack = await this.prisma.pack.findUnique({
      where: { id: dto.packId },
    });

    if (!pack || !pack.isActive) {
      throw new BadRequestException('This credit pack is not available.');
    }

    const amounts = packAmounts(pack);
    const allowed = Object.keys(amounts);
    if (allowed.length === 0) {
      throw new BadRequestException('This credit pack cannot be bought online.');
    }

    const { stripe, config } = await this.getStripeClient();

    // Only currencies the pack has a price for. An asked-for currency must be one of them;
    // the platform default is used when it is, otherwise the pack's first price.
    let targetCurrency: string;
    if (dto.currency) {
      targetCurrency = dto.currency.toLowerCase();
      if (!allowed.includes(targetCurrency)) {
        throw new BadRequestException('This pack cannot be paid in that currency.');
      }
    } else {
      const brandingSetting = await this.prisma.platformSetting.findUnique({
        where: { key: 'SITE_BRANDING' },
      });
      const preferred = String(
        (brandingSetting?.value as any)?.defaultCurrency || config.defaultCurrency || 'INR',
      ).toLowerCase();
      targetCurrency = allowed.includes(preferred) ? preferred : allowed[0];
    }
    const unitAmount = amounts[targetCurrency];

    const totalCredits = pack.ordersCount + (pack.bonusCredits || 0);
    const sep = returnUrl.includes('?') ? '&' : '?';

    try {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });

      const session = await stripe.checkout.sessions.create({
        line_items: [
          {
            price_data: {
              currency: targetCurrency,
              product_data: {
                name: `${pack.name} (${totalCredits.toLocaleString()} Orders Credit Pack)`,
                description: `Prepaid Order Credits Top-Up for ${restaurant.name} (${pack.ordersCount.toLocaleString()} orders + ${(pack.bonusCredits || 0).toLocaleString()} free bonus)`,
              },
              unit_amount: unitAmount,
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: `${returnUrl}${sep}session_id={CHECKOUT_SESSION_ID}&success=true`,
        cancel_url: `${returnUrl}${sep}canceled=true`,
        client_reference_id: restaurant.id,
        customer_email: user?.email || undefined,
        metadata: {
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          packId: pack.id,
          packName: pack.name,
          ordersCount: String(pack.ordersCount),
          bonusCredits: String(pack.bonusCredits || 0),
          totalCredits: String(totalCredits),
          priceCharged: String(unitAmount / 100),
          currency: targetCurrency.toUpperCase(),
          userId,
        },
      });

      if (!session.url) {
        throw new Error('No checkout URL');
      }

      return {
        checkoutUrl: session.url,
        sessionId: session.id,
      };
    } catch (err: any) {
      this.logger.warn(`Stripe checkout failed: ${err?.type || err?.name || 'error'} ${err?.code || ''}`.trim());
      throw new BadRequestException('Could not start the payment. Please try again.');
    }
  }

  /**
   * 4. Verify and Fulfill Paid Stripe Checkout Session (owner app, after coming back from Stripe)
   */
  async verifyAndFulfillStripeSession(sessionId: string, userId: string) {
    if (!sessionId || !sessionId.trim()) {
      throw new BadRequestException('Invalid session ID');
    }

    const { stripe } = await this.getStripeClient();

    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId.trim());
    } catch {
      throw new BadRequestException('This payment could not be found.');
    }

    const restaurantId = session.metadata?.restaurantId || session.client_reference_id;
    if (!restaurantId) {
      throw new BadRequestException('This payment is not linked to a restaurant.');
    }

    // Verify user has access to this restaurant
    await this.verifyRestaurantAccess(restaurantId, userId);

    return this.fulfilSession(session);
  }

  /** Stripe webhook: verified with the signing secret of the active mode, then the same fulfilment */
  async handleStripeWebhook(rawBody: Buffer, signature: string) {
    const { stripe, config } = await this.getStripeClient();
    if (!config.webhookSecret) {
      this.logger.warn('Stripe webhook received but no webhook signing secret is set');
      throw new BadRequestException('Webhook is not set up');
    }

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, config.webhookSecret);
    } catch {
      throw new BadRequestException('Invalid signature');
    }

    // A test-mode payment never adds credits in live mode (and the other way round)
    if (Boolean(event.livemode) !== (config.mode === 'live')) {
      return { received: true, ignored: true };
    }

    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status === 'paid') {
        try {
          await this.fulfilSession(session);
        } catch (err: any) {
          // Not a payment of ours, or one that does not match its pack: acknowledge so Stripe stops retrying
          if (err instanceof BadRequestException || err instanceof NotFoundException) {
            this.logger.warn(`Stripe session ${session.id} not fulfilled: ${err.message}`);
            return { received: true, fulfilled: false };
          }
          throw err;
        }
      }
    }
    return { received: true };
  }

  /** Adds the pack's credits once per Stripe session, after checking the payment matches the pack */
  private async fulfilSession(session: Stripe.Checkout.Session) {
    if (session.payment_status !== 'paid') {
      throw new BadRequestException('Payment has not been completed.');
    }

    const restaurantId = session.metadata?.restaurantId || session.client_reference_id;
    const packId = session.metadata?.packId;
    if (!restaurantId || !packId) {
      throw new BadRequestException('This payment is not linked to a credit pack.');
    }

    const [restaurant, pack] = await Promise.all([
      this.prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { id: true } }),
      this.prisma.pack.findUnique({ where: { id: packId } }),
    ]);
    if (!restaurant) throw new NotFoundException('Restaurant not found');
    if (!pack) throw new BadRequestException('This payment is not linked to a credit pack.');

    // Credits come from the pack, not from the session's metadata; the amount paid must match it
    if (!sessionMatchesPack(session, pack)) {
      this.logger.warn(
        `Stripe session ${session.id}: paid ${session.amount_total} ${session.currency} does not match pack ${pack.id}`,
      );
      throw new BadRequestException('This payment does not match the pack price. Please contact support.');
    }

    const totalCredits = pack.ordersCount + (pack.bonusCredits || 0);
    const packName = pack.name || 'Order Credit Pack';
    if (totalCredits <= 0) {
      throw new BadRequestException('This pack has no credits.');
    }

    const idempotencyKey = `STRIPE_SESSION:${session.id}`;

    // Atomic execution with PostgreSQL transaction-scoped advisory lock + idempotency protection
    return this.prisma.$transaction(async (tx) => {
      // Serialize concurrent fulfilment (owner app and webhook) for the same Stripe session ID
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${session.id}))`;

      const existing = await tx.creditLedger.findFirst({
        where: {
          OR: [{ idempotencyKey }, { restaurantId: restaurant.id, refId: session.id }],
        },
      });

      if (existing) {
        return {
          success: true,
          message: 'Credits for this payment have already been applied to your balance.',
          packName,
          creditsAdded: existing.delta,
          newBalance: existing.balanceAfter,
          paymentMethod: 'STRIPE',
          invoiceRef: existing.refId,
          isDuplicate: true,
        };
      }

      const updatedRest = await tx.restaurant.update({
        where: { id: restaurant.id },
        data: {
          creditBalance: {
            increment: totalCredits,
          },
        },
        select: { creditBalance: true, name: true },
      });

      const ledgerEntry = await tx.creditLedger.create({
        data: {
          restaurantId: restaurant.id,
          delta: totalCredits,
          reason: 'PACK_PURCHASE',
          refId: session.id,
          idempotencyKey,
          balanceAfter: updatedRest.creditBalance,
        },
      });

      return {
        success: true,
        message: `Successfully topped up ${totalCredits.toLocaleString()} credits via Stripe!`,
        packName,
        creditsAdded: totalCredits,
        newBalance: updatedRest.creditBalance,
        paymentMethod: 'STRIPE',
        invoiceRef: ledgerEntry.refId,
        createdAt: ledgerEntry.createdAt,
      };
    });
  }

  /**
   * 5. Legacy / Direct Purchase Pack (Enforces Stripe Checkout)
   */
  async purchasePack(dto: PurchasePackDto, userId: string, returnUrl: string) {
    return this.createStripeCheckoutSession(
      { restaurantId: dto.restaurantId, packId: dto.packId, currency: dto.currency },
      userId,
      returnUrl,
    );
  }

  /**
   * 4. Super Admin: Manual Credit Adjustment
   */
  async adjustCredits(dto: AdjustCreditsDto, adminUserId: string) {
    // Validate restaurant
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: dto.restaurantId },
    });

    if (!restaurant) {
      throw new NotFoundException(`Restaurant ${dto.restaurantId} not found.`);
    }

    if (dto.delta === 0) {
      throw new BadRequestException(`Adjustment delta cannot be 0.`);
    }

    const refId = `ADMIN_ADJ_${Date.now()}_${adminUserId.substring(0, 8)}`;

    return this.prisma.$transaction(async (tx) => {
      const updatedRest = await tx.restaurant.update({
        where: { id: restaurant.id },
        data: {
          creditBalance: {
            increment: dto.delta,
          },
        },
        select: { creditBalance: true, name: true },
      });

      const ledgerEntry = await tx.creditLedger.create({
        data: {
          restaurantId: restaurant.id,
          delta: dto.delta,
          reason: dto.reason.trim().toUpperCase() || 'ADMIN_ADJUSTMENT',
          refId,
          balanceAfter: updatedRest.creditBalance,
        },
      });

      return {
        success: true,
        message: `Credit adjusted by ${dto.delta > 0 ? '+' : ''}${dto.delta}`,
        newBalance: updatedRest.creditBalance,
        entry: ledgerEntry,
      };
    });
  }
}
