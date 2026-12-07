export declare class CreateCheckoutDto {
    restaurantId: string;
    packId: string;
    currency?: string;
    returnUrl?: string;
}
export declare class PurchasePackDto extends CreateCheckoutDto {
    paymentMethod?: 'STRIPE' | 'RAZORPAY' | 'MOCK_CARD';
    idempotencyKey?: string;
}
export declare class VerifySessionDto {
    sessionId: string;
}
