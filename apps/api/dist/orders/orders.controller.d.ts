import { OrdersService } from './orders.service';
import { CreateOrderDto, UpdateOrderStatusDto, UpdatePaymentStatusDto, UpdatePaymentSettingsDto } from './dto/order.dto';
export declare class OrdersController {
    private readonly ordersService;
    constructor(ordersService: OrdersService);
    createOrder(dto: CreateOrderDto, storefrontToken?: string): Promise<{
        message: string;
        order: {
            restaurant: {
                name: string;
                id: string;
                slug: string;
                defaultCurrency: string;
                themeConfig: import("@prisma/client/runtime/library").JsonValue;
                paymentConfig: import("@prisma/client/runtime/library").JsonValue;
            };
            branch: {
                name: string;
                id: string;
                slug: string;
                phone: string | null;
                address: string | null;
                currency: string;
            };
            items: ({
                product: {
                    name: string;
                    id: string;
                    imageUrl: string | null;
                    translations: import("@prisma/client/runtime/library").JsonValue;
                };
            } & {
                orderId: string;
                id: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: import("@prisma/client/runtime/library").Decimal;
                totalPrice: import("@prisma/client/runtime/library").Decimal;
                notes: string | null;
            })[];
        } & {
            restaurantId: string;
            branchId: string;
            id: string;
            status: import("@prisma/client").$Enums.OrderStatus;
            createdAt: Date;
            updatedAt: Date;
            orderNumber: number;
            tableNumber: string | null;
            customerName: string;
            customerPhone: string;
            orderNotes: string | null;
            orderType: import("@prisma/client").$Enums.OrderType;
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
        };
    }>;
    getTvBoardOrders(targetId: string): Promise<{
        restaurantName: string;
        branchName: string;
        restaurantId: string;
        branchId: string | null;
        orders: {
            id: string;
            status: import("@prisma/client").$Enums.OrderStatus;
            createdAt: Date;
            updatedAt: Date;
            orderNumber: number;
            tableNumber: string | null;
            customerName: string;
            orderType: import("@prisma/client").$Enums.OrderType;
            prepTimeMinutes: number | null;
            prepStartedAt: Date | null;
            estimatedReadyAt: Date | null;
        }[];
    }>;
    getOrderById(id: string): Promise<{
        restaurant: {
            name: string;
            id: string;
            slug: string;
            logoUrl: string | null;
            defaultCurrency: string;
            themeConfig: import("@prisma/client/runtime/library").JsonValue;
            paymentConfig: import("@prisma/client/runtime/library").JsonValue;
        };
        branch: {
            name: string;
            id: string;
            slug: string;
            phone: string | null;
            address: string | null;
            currency: string;
        };
        items: ({
            product: {
                name: string;
                id: string;
                imageUrl: string | null;
                translations: import("@prisma/client/runtime/library").JsonValue;
            };
        } & {
            orderId: string;
            id: string;
            productId: string;
            productName: string;
            quantity: number;
            unitPrice: import("@prisma/client/runtime/library").Decimal;
            totalPrice: import("@prisma/client/runtime/library").Decimal;
            notes: string | null;
        })[];
    } & {
        restaurantId: string;
        branchId: string;
        id: string;
        status: import("@prisma/client").$Enums.OrderStatus;
        createdAt: Date;
        updatedAt: Date;
        orderNumber: number;
        tableNumber: string | null;
        customerName: string;
        customerPhone: string;
        orderNotes: string | null;
        orderType: import("@prisma/client").$Enums.OrderType;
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
    }>;
    getOwnerOrders(restaurantId: string, user: any, status?: string, branchId?: string, startDate?: string, endDate?: string): Promise<{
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
                name: string;
                id: string;
                slug: string;
            };
            items: ({
                product: {
                    name: string;
                    id: string;
                    imageUrl: string | null;
                };
            } & {
                orderId: string;
                id: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: import("@prisma/client/runtime/library").Decimal;
                totalPrice: import("@prisma/client/runtime/library").Decimal;
                notes: string | null;
            })[];
        } & {
            restaurantId: string;
            branchId: string;
            id: string;
            status: import("@prisma/client").$Enums.OrderStatus;
            createdAt: Date;
            updatedAt: Date;
            orderNumber: number;
            tableNumber: string | null;
            customerName: string;
            customerPhone: string;
            orderNotes: string | null;
            orderType: import("@prisma/client").$Enums.OrderType;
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
        })[];
    }>;
    updateOrderStatus(id: string, user: any, dto: UpdateOrderStatusDto): Promise<{
        message: string;
        order: {
            restaurant: {
                name: string;
                id: string;
                slug: string;
                logoUrl: string | null;
                defaultCurrency: string;
                creditBalance: number;
            };
            branch: {
                name: string;
                id: string;
                slug: string;
                phone: string | null;
                address: string | null;
                currency: string;
            };
            items: ({
                product: {
                    name: string;
                    id: string;
                    imageUrl: string | null;
                };
            } & {
                orderId: string;
                id: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: import("@prisma/client/runtime/library").Decimal;
                totalPrice: import("@prisma/client/runtime/library").Decimal;
                notes: string | null;
            })[];
        } & {
            restaurantId: string;
            branchId: string;
            id: string;
            status: import("@prisma/client").$Enums.OrderStatus;
            createdAt: Date;
            updatedAt: Date;
            orderNumber: number;
            tableNumber: string | null;
            customerName: string;
            customerPhone: string;
            orderNotes: string | null;
            orderType: import("@prisma/client").$Enums.OrderType;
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
        };
    }>;
    updatePaymentStatus(id: string, user: any, dto: UpdatePaymentStatusDto): Promise<{
        message: string;
        order: {
            branch: {
                name: string;
                id: string;
            };
            items: ({
                product: {
                    name: string;
                    id: string;
                    imageUrl: string | null;
                    translations: import("@prisma/client/runtime/library").JsonValue;
                };
            } & {
                orderId: string;
                id: string;
                productId: string;
                productName: string;
                quantity: number;
                unitPrice: import("@prisma/client/runtime/library").Decimal;
                totalPrice: import("@prisma/client/runtime/library").Decimal;
                notes: string | null;
            })[];
        } & {
            restaurantId: string;
            branchId: string;
            id: string;
            status: import("@prisma/client").$Enums.OrderStatus;
            createdAt: Date;
            updatedAt: Date;
            orderNumber: number;
            tableNumber: string | null;
            customerName: string;
            customerPhone: string;
            orderNotes: string | null;
            orderType: import("@prisma/client").$Enums.OrderType;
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
        };
    }>;
    getPaymentSettings(restaurantId: string, user: any): Promise<{
        restaurantId: string;
        restaurantName: string;
        enableCash: boolean;
        enableUpi: boolean;
        upiId: any;
        upiName: any;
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
        enableTax: any;
        taxRate: any;
        gstNumber: any;
    }>;
}
