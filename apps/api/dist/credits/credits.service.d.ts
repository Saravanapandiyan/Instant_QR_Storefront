import Stripe from 'stripe';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCheckoutDto, PurchasePackDto } from './dto/purchase-pack.dto';
import { AdjustCreditsDto } from './dto/adjust-credits.dto';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
type PackPrice = {
    priceInr: unknown;
    priceUsd: unknown;
};
export declare function packAmounts(pack: PackPrice): Record<string, number>;
export declare function sessionMatchesPack(session: Pick<Stripe.Checkout.Session, 'payment_status' | 'amount_total' | 'currency'>, pack: PackPrice): boolean;
export declare class CreditsService {
    private readonly prisma;
    private readonly access;
    private readonly logger;
    constructor(prisma: PrismaService, access: RestaurantAccessService);
    private verifyRestaurantAccess;
    getBalance(restaurantId: string, userId: string): Promise<{
        restaurantId: string;
        restaurantName: string;
        creditBalance: number;
        enableGraceCredits: boolean;
        isGraceMode: boolean;
        graceOrdersUsed: number;
        graceOrdersRemaining: number;
        isExhausted: boolean;
        isLowCredit: boolean;
    }>;
    getLedger(restaurantId: string, userId: string, limit?: number, page?: number): Promise<{
        entries: {
            id: string;
            createdAt: Date;
            restaurantId: string;
            reason: string;
            delta: number;
            refId: string | null;
            idempotencyKey: string | null;
            balanceAfter: number;
        }[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    private loadStripeConfig;
    private getStripeClient;
    resolveReturnUrl(returnUrl: string | undefined, origin: string | undefined): string;
    createStripeCheckoutSession(dto: Pick<CreateCheckoutDto, 'restaurantId' | 'packId' | 'currency'>, userId: string, returnUrl: string): Promise<{
        checkoutUrl: string;
        sessionId: string;
    }>;
    verifyAndFulfillStripeSession(sessionId: string, userId: string): Promise<{
        success: boolean;
        message: string;
        packName: string;
        creditsAdded: number;
        newBalance: number;
        paymentMethod: string;
        invoiceRef: string | null;
        isDuplicate: boolean;
        createdAt?: undefined;
    } | {
        success: boolean;
        message: string;
        packName: string;
        creditsAdded: number;
        newBalance: number;
        paymentMethod: string;
        invoiceRef: string | null;
        createdAt: Date;
        isDuplicate?: undefined;
    }>;
    handleStripeWebhook(rawBody: Buffer, signature: string): Promise<{
        received: boolean;
        ignored: boolean;
        fulfilled?: undefined;
    } | {
        received: boolean;
        fulfilled: boolean;
        ignored?: undefined;
    } | {
        received: boolean;
        ignored?: undefined;
        fulfilled?: undefined;
    }>;
    private fulfilSession;
    purchasePack(dto: PurchasePackDto, userId: string, returnUrl: string): Promise<{
        checkoutUrl: string;
        sessionId: string;
    }>;
    adjustCredits(dto: AdjustCreditsDto, adminUserId: string): Promise<{
        success: boolean;
        message: string;
        newBalance: number;
        entry: {
            id: string;
            createdAt: Date;
            restaurantId: string;
            reason: string;
            delta: number;
            refId: string | null;
            idempotencyKey: string | null;
            balanceAfter: number;
        };
    }>;
}
export {};
