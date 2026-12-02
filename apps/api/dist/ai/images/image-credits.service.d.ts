import { Prisma } from '@prisma/client';
export declare class ImageCreditsService {
    reserve(tx: Prisma.TransactionClient, restaurantId: string, taskId: string, amount: number): Promise<boolean>;
    settle(tx: Prisma.TransactionClient, taskId: string): Promise<void>;
    refund(tx: Prisma.TransactionClient, taskId: string): Promise<void>;
    private record;
}
