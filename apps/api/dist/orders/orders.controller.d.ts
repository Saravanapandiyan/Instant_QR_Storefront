import { OrdersService } from './orders.service';
import { CreateOrderDto, UpdateOrderStatusDto, UpdatePaymentStatusDto, UpdatePaymentSettingsDto, OwnerOrdersQueryDto } from './dto/order.dto';
export declare class OrdersController {
    private readonly ordersService;
    constructor(ordersService: OrdersService);
    createOrder(dto: CreateOrderDto, storefrontToken?: string): Promise<{
        message: string;
        order: {
            restaurant: {
                id: string;
                slug: string;
                name: string;
                defaultCurrency: string;
                themeConfig: import("@prisma/client/runtime/library").JsonValue;
                paymentConfig: import("@prisma/client/runtime/library").JsonValue;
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
                    translations: import("@prisma/client/runtime/library").JsonValue;
                };
            } & {
                id: string;
                orderId: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: import("@prisma/client/runtime/library").Decimal;
                totalPrice: import("@prisma/client/runtime/library").Decimal;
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
            subtotal: import("@prisma/client/runtime/library").Decimal;
            tax: import("@prisma/client/runtime/library").Decimal;
            totalAmount: import("@prisma/client/runtime/library").Decimal;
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
                themeConfig: import("@prisma/client/runtime/library").JsonValue;
                paymentConfig: import("@prisma/client/runtime/library").JsonValue;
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
                    translations: import("@prisma/client/runtime/library").JsonValue;
                };
            } & {
                id: string;
                orderId: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: import("@prisma/client/runtime/library").Decimal;
                totalPrice: import("@prisma/client/runtime/library").Decimal;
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
            subtotal: import("@prisma/client/runtime/library").Decimal;
            tax: import("@prisma/client/runtime/library").Decimal;
            totalAmount: import("@prisma/client/runtime/library").Decimal;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
            cancelReason: string | null;
            cancelledAt: Date | null;
            waitingNotifiedAt: Date | null;
            clientRequestId: string | null;
        };
    }>;
    getTvBoardOrders(targetId: string, user: any): Promise<{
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
    getOrderById(id: string): Promise<{
        restaurant: {
            id: string;
            slug: string;
            name: string;
            logoUrl: string | null;
            defaultCurrency: string;
            themeConfig: import("@prisma/client/runtime/library").JsonValue;
            paymentConfig: import("@prisma/client/runtime/library").JsonValue;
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
                translations: import("@prisma/client/runtime/library").JsonValue;
            };
        } & {
            id: string;
            orderId: string;
            productId: string;
            productName: string;
            quantity: number;
            unitPrice: import("@prisma/client/runtime/library").Decimal;
            totalPrice: import("@prisma/client/runtime/library").Decimal;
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
        subtotal: import("@prisma/client/runtime/library").Decimal;
        tax: import("@prisma/client/runtime/library").Decimal;
        totalAmount: import("@prisma/client/runtime/library").Decimal;
        prepTimeMinutes: number | null;
        prepStartedAt: Date | null;
        estimatedReadyAt: Date | null;
        cancelReason: string | null;
        cancelledAt: Date | null;
        waitingNotifiedAt: Date | null;
        clientRequestId: string | null;
    }>;
    getOwnerOrders(restaurantId: string, user: any, query: OwnerOrdersQueryDto): Promise<{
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
                unitPrice: import("@prisma/client/runtime/library").Decimal;
                totalPrice: import("@prisma/client/runtime/library").Decimal;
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
            subtotal: import("@prisma/client/runtime/library").Decimal;
            tax: import("@prisma/client/runtime/library").Decimal;
            totalAmount: import("@prisma/client/runtime/library").Decimal;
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
    getOwnerOrderSummary(restaurantId: string, user: any, branchId?: string, todayStart?: string): Promise<{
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
    updateOrderStatus(id: string, user: any, dto: UpdateOrderStatusDto): Promise<{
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
                unitPrice: import("@prisma/client/runtime/library").Decimal;
                totalPrice: import("@prisma/client/runtime/library").Decimal;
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
            subtotal: import("@prisma/client/runtime/library").Decimal;
            tax: import("@prisma/client/runtime/library").Decimal;
            totalAmount: import("@prisma/client/runtime/library").Decimal;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
            cancelReason: string | null;
            cancelledAt: Date | null;
            waitingNotifiedAt: Date | null;
            clientRequestId: string | null;
        };
    }>;
    updatePaymentStatus(id: string, user: any, dto: UpdatePaymentStatusDto): Promise<{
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
                    translations: import("@prisma/client/runtime/library").JsonValue;
                };
            } & {
                id: string;
                orderId: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: import("@prisma/client/runtime/library").Decimal;
                totalPrice: import("@prisma/client/runtime/library").Decimal;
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
            subtotal: import("@prisma/client/runtime/library").Decimal;
            tax: import("@prisma/client/runtime/library").Decimal;
            totalAmount: import("@prisma/client/runtime/library").Decimal;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
            cancelReason: string | null;
            cancelledAt: Date | null;
            waitingNotifiedAt: Date | null;
            clientRequestId: string | null;
        };
    }>;
    getPaymentSettings(restaurantId: string, user: any): Promise<{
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
    updatePaymentSettings(restaurantId: string, user: any, dto: UpdatePaymentSettingsDto): Promise<{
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
}
