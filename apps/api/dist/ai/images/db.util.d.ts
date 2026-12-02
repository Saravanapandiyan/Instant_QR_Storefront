import { Prisma } from '@prisma/client';
export declare function advisoryLock(tx: Prisma.TransactionClient, name: string): Promise<void>;
export declare const TX_OPTIONS: {
    maxWait: number;
    timeout: number;
};
