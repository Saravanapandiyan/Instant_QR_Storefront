import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto, UpdateOrderStatusDto, UpdatePaymentStatusDto, UpdatePaymentSettingsDto, OwnerOrdersQueryDto } from './dto/order.dto';
import { OrderStatus, Prisma } from '@prisma/client';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
import { OrdersGateway } from './orders.gateway';
import { PushService } from '../push/push.service';
import { NotificationsService } from '../notifications/notifications.service';
export declare function minAllowedCreditBalance(creditConfig: unknown): number;
export declare function claimNextOrderNumber(tx: Pick<Prisma.TransactionClient, '$queryRaw'>, restaurantId: string): Promise<number>;
export declare class OrdersService {
    private readonly prisma;
    private readonly access;
    private readonly ordersGateway?;
    private readonly push?;
    private readonly notifications?;
    private readonly logger;
    constructor(prisma: PrismaService, access: RestaurantAccessService, ordersGateway?: OrdersGateway | undefined, push?: PushService | undefined, notifications?: NotificationsService | undefined);
    private calculateDistanceMeters;
    createOrder(dto: CreateOrderDto, storefrontToken?: string): Promise<{
        message: string;
        order: {
            restaurant: {
                id: string;
                slug: string;
                name: string;
                defaultCurrency: string;
                themeConfig: Prisma.JsonValue;
                paymentConfig: Prisma.JsonValue;
            };
            branch: {
                id: string;
                slug: string;
                name: string;
                address: string | null;
                phone: string | null;
                currency: string;
            };
            items: ({
                product: {
                    id: string;
                    name: string;
                    imageUrl: string | null;
                    translations: Prisma.JsonValue;
                };
            } & {
                id: string;
                orderId: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: Prisma.Decimal;
                totalPrice: Prisma.Decimal;
                notes: string | null;
            })[];
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            restaurantId: string;
            tableNumber: string | null;
            branchId: string;
            orderNumber: number;
            customerName: string;
            customerPhone: string;
            orderNotes: string | null;
            orderType: import("@prisma/client").$Enums.OrderType;
            status: import("@prisma/client").$Enums.OrderStatus;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            subtotal: Prisma.Decimal;
            tax: Prisma.Decimal;
            totalAmount: Prisma.Decimal;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
            cancelReason: string | null;
            cancelledAt: Date | null;
            waitingNotifiedAt: Date | null;
            clientRequestId: string | null;
        };
        isDuplicate: boolean;
    } | {
        message: string;
        order: {
            restaurant: {
                id: string;
                slug: string;
                name: string;
                defaultCurrency: string;
                themeConfig: Prisma.JsonValue;
                paymentConfig: Prisma.JsonValue;
            };
            branch: {
                id: string;
                slug: string;
                name: string;
                address: string | null;
                phone: string | null;
                currency: string;
            };
            items: ({
                product: {
                    id: string;
                    name: string;
                    imageUrl: string | null;
                    translations: Prisma.JsonValue;
                };
            } & {
                id: string;
                orderId: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: Prisma.Decimal;
                totalPrice: Prisma.Decimal;
                notes: string | null;
            })[];
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            restaurantId: string;
            tableNumber: string | null;
            branchId: string;
            orderNumber: number;
            customerName: string;
            customerPhone: string;
            orderNotes: string | null;
            orderType: import("@prisma/client").$Enums.OrderType;
            status: import("@prisma/client").$Enums.OrderStatus;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            subtotal: Prisma.Decimal;
            tax: Prisma.Decimal;
            totalAmount: Prisma.Decimal;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
            cancelReason: string | null;
            cancelledAt: Date | null;
            waitingNotifiedAt: Date | null;
            clientRequestId: string | null;
        };
    }>;
    private findOrderByClientRequestId;
    getOrderById(orderId: string): Promise<{
        restaurant: {
            id: string;
            slug: string;
            name: string;
            logoUrl: string | null;
            defaultCurrency: string;
            themeConfig: Prisma.JsonValue;
            paymentConfig: Prisma.JsonValue;
        };
        branch: {
            id: string;
            slug: string;
            name: string;
            address: string | null;
            phone: string | null;
            currency: string;
        };
        items: ({
            product: {
                id: string;
                name: string;
                imageUrl: string | null;
                translations: Prisma.JsonValue;
            };
        } & {
            id: string;
            orderId: string;
            productId: string;
            productName: string;
            quantity: number;
            unitPrice: Prisma.Decimal;
            totalPrice: Prisma.Decimal;
            notes: string | null;
        })[];
    } & {
        id: string;
        createdAt: Date;
        updatedAt: Date;
        restaurantId: string;
        tableNumber: string | null;
        branchId: string;
        orderNumber: number;
        customerName: string;
        customerPhone: string;
        orderNotes: string | null;
        orderType: import("@prisma/client").$Enums.OrderType;
        status: import("@prisma/client").$Enums.OrderStatus;
        paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
        paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
        subtotal: Prisma.Decimal;
        tax: Prisma.Decimal;
        totalAmount: Prisma.Decimal;
        prepTimeMinutes: number | null;
        prepStartedAt: Date | null;
        estimatedReadyAt: Date | null;
        cancelReason: string | null;
        cancelledAt: Date | null;
        waitingNotifiedAt: Date | null;
        clientRequestId: string | null;
    }>;
    getOwnerOrderSummary(restaurantId: string, userId: string, query: {
        branchId?: string;
        todayStart?: string;
    }): Promise<{
        allTime: {
            count: number;
            volume: number;
            paidVolume: number;
            dineInCount: number;
            cashCount: number;
            cashCollected: number;
            onlineCount: number;
            onlineCollected: number;
        };
        today: {
            count: number;
            volume: number;
            paidVolume: number;
            dineInCount: number;
            cashCount: number;
            cashCollected: number;
            onlineCount: number;
            onlineCollected: number;
        } | null;
    }>;
    getOwnerOrders(restaurantId: string, userId: string, query?: OwnerOrdersQueryDto): Promise<{
        counts: {
            all: number;
            pending: number;
            preparing: number;
            ready: number;
            completed: number;
            cancelled: number;
        };
        orders: ({
            branch: {
                id: string;
                slug: string;
                name: string;
            };
            items: ({
                product: {
                    id: string;
                    name: string;
                    imageUrl: string | null;
                };
            } & {
                id: string;
                orderId: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: Prisma.Decimal;
                totalPrice: Prisma.Decimal;
                notes: string | null;
            })[];
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            restaurantId: string;
            tableNumber: string | null;
            branchId: string;
            orderNumber: number;
            customerName: string;
            customerPhone: string;
            orderNotes: string | null;
            orderType: import("@prisma/client").$Enums.OrderType;
            status: import("@prisma/client").$Enums.OrderStatus;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            subtotal: Prisma.Decimal;
            tax: Prisma.Decimal;
            totalAmount: Prisma.Decimal;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
            cancelReason: string | null;
            cancelledAt: Date | null;
            waitingNotifiedAt: Date | null;
            clientRequestId: string | null;
        })[];
        limit: number;
    }>;
    getTvBoardOrders(targetId: string, user: {
        id: string;
        role?: string | null;
    }): Promise<{
        restaurantName: string;
        branchName: string;
        restaurantId: string;
        branchId: string | null;
        orders: {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            tableNumber: string | null;
            orderNumber: number;
            customerName: string;
            orderType: import("@prisma/client").$Enums.OrderType;
            status: import("@prisma/client").$Enums.OrderStatus;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
        }[];
    }>;
    updateOrderStatus(orderId: string, userId: string, dto: UpdateOrderStatusDto): Promise<{
        message: string;
        order: {
            restaurant: {
                id: string;
                slug: string;
                name: string;
                logoUrl: string | null;
                defaultCurrency: string;
                creditBalance: number;
            };
            branch: {
                id: string;
                slug: string;
                name: string;
                address: string | null;
                phone: string | null;
                currency: string;
            };
            items: ({
                product: {
                    id: string;
                    name: string;
                    imageUrl: string | null;
                };
            } & {
                id: string;
                orderId: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: Prisma.Decimal;
                totalPrice: Prisma.Decimal;
                notes: string | null;
            })[];
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            restaurantId: string;
            tableNumber: string | null;
            branchId: string;
            orderNumber: number;
            customerName: string;
            customerPhone: string;
            orderNotes: string | null;
            orderType: import("@prisma/client").$Enums.OrderType;
            status: import("@prisma/client").$Enums.OrderStatus;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            subtotal: Prisma.Decimal;
            tax: Prisma.Decimal;
            totalAmount: Prisma.Decimal;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
            cancelReason: string | null;
            cancelledAt: Date | null;
            waitingNotifiedAt: Date | null;
            clientRequestId: string | null;
        };
    }>;
    claimOrderStatus(tx: Pick<Prisma.TransactionClient, 'order'>, orderId: string, readStatus: OrderStatus, data: Prisma.OrderUncheckedUpdateManyInput): Promise<void>;
    chargeOrderCredit(tx: Pick<Prisma.TransactionClient, 'creditLedger' | 'restaurant' | 'platformSetting'>, restaurantId: string, orderId: string): Promise<void>;
    updatePaymentStatus(orderId: string, userId: string, dto: UpdatePaymentStatusDto): Promise<{
        message: string;
        order: {
            branch: {
                id: string;
                name: string;
            };
            items: ({
                product: {
                    id: string;
                    name: string;
                    imageUrl: string | null;
                    translations: Prisma.JsonValue;
                };
            } & {
                id: string;
                orderId: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: Prisma.Decimal;
                totalPrice: Prisma.Decimal;
                notes: string | null;
            })[];
        } & {
            id: string;
            createdAt: Date;
            updatedAt: Date;
            restaurantId: string;
            tableNumber: string | null;
            branchId: string;
            orderNumber: number;
            customerName: string;
            customerPhone: string;
            orderNotes: string | null;
            orderType: import("@prisma/client").$Enums.OrderType;
            status: import("@prisma/client").$Enums.OrderStatus;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            subtotal: Prisma.Decimal;
            tax: Prisma.Decimal;
            totalAmount: Prisma.Decimal;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
            cancelReason: string | null;
            cancelledAt: Date | null;
            waitingNotifiedAt: Date | null;
            clientRequestId: string | null;
        };
    }>;
    getPaymentSettings(restaurantId: string, userId: string): Promise<{
        restaurantId: string;
        restaurantName: string;
        enableCash: boolean;
        enableUpi: boolean;
        upiId: any;
        upiName: any;
        upiType: any;
        enableTax: boolean;
        taxRate: any;
        gstNumber: any;
    }>;
    updatePaymentSettings(restaurantId: string, userId: string, dto: UpdatePaymentSettingsDto): Promise<{
        message: string;
        enableCash: any;
        enableUpi: any;
        upiId: any;
        upiName: any;
        upiType: any;
        enableTax: any;
        taxRate: any;
        gstNumber: any;
    }>;
    private verifyTurnstile;
}
