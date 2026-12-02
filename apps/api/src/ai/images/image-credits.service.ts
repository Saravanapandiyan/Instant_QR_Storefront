import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * One reservation and at most one refund per task, guaranteed by the task's credit state
 * and a unique ledger key. Success only settles the reservation; no second movement.
 */
@Injectable()
export class ImageCreditsService {
  /** Returns false when the balance does not cover the amount */
  async reserve(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    taskId: string,
    amount: number,
  ): Promise<boolean> {
    if (amount <= 0) return true;
    const debit = await tx.restaurant.updateMany({
      where: { id: restaurantId, creditBalance: { gte: amount } },
      data: { creditBalance: { decrement: amount } },
    });
    if (debit.count !== 1) return false;
    await this.record(tx, restaurantId, -amount, 'AI_IMAGE', taskId, `aiimg:reserve:${taskId}`);
    return true;
  }

  async settle(tx: Prisma.TransactionClient, taskId: string): Promise<void> {
    await tx.aiImageTask.updateMany({
      where: { id: taskId, creditState: 'RESERVED' },
      data: { creditState: 'SETTLED' },
    });
  }

  async refund(tx: Prisma.TransactionClient, taskId: string): Promise<void> {
    const claimed = await tx.aiImageTask.updateMany({
      where: { id: taskId, creditState: 'RESERVED' },
      data: { creditState: 'REFUNDED' },
    });
    if (claimed.count !== 1) return;
    const task = await tx.aiImageTask.findUniqueOrThrow({ where: { id: taskId } });
    const credited = await tx.restaurant.updateMany({
      where: { id: task.restaurantId },
      data: { creditBalance: { increment: task.creditsReserved } },
    });
    if (credited.count !== 1) return; // deleted restaurant: nothing to credit
    await this.record(
      tx,
      task.restaurantId,
      task.creditsReserved,
      'AI_IMAGE_REFUND',
      taskId,
      `aiimg:refund:${taskId}`,
    );
  }

  private async record(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    delta: number,
    reason: string,
    refId: string,
    idempotencyKey: string,
  ) {
    const { creditBalance } = await tx.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { creditBalance: true },
    });
    await tx.creditLedger.create({
      data: { restaurantId, delta, reason, refId, idempotencyKey, balanceAfter: creditBalance },
    });
  }
}
