import { CreditsService } from './credits.service';
import { CreateCheckoutDto, PurchasePackDto, VerifySessionDto } from './dto/purchase-pack.dto';
import { AdjustCreditsDto } from './dto/adjust-credits.dto';
export declare class CreditsController {
    private readonly creditsService;
    constructor(creditsService: CreditsService);
    getBalance(restaurantId: string, req: any): Promise<{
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
    getLedger(restaurantId: string, limit?: number, page?: number, req?: any): Promise<{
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
    createCheckout(dto: CreateCheckoutDto, req: any): Promise<{
        checkoutUrl: string;
        sessionId: string;
    }>;
    verifySession(dto: VerifySessionDto, req: any): Promise<{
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
    purchasePack(dto: PurchasePackDto, req: any): Promise<{
        checkoutUrl: string;
        sessionId: string;
    }>;
    stripeWebhook(req: any, signature?: string): Promise<{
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
    adjustCredits(dto: AdjustCreditsDto, req: any): Promise<{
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
