import { BadRequestException, ConflictException } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { OrdersService, claimNextOrderNumber, minAllowedCreditBalance } from './orders.service';

function service() {
  return new OrdersService({} as any, {} as any);
}

describe('claimNextOrderNumber', () => {
  it('bumps the restaurant counter in one statement and returns the new number', async () => {
    const tx = { $queryRaw: jest.fn().mockResolvedValue([{ lastOrderNumber: 42 }]) };
    await expect(claimNextOrderNumber(tx as any, 'r1')).resolves.toBe(42);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    const sql = (tx.$queryRaw.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(sql).toContain('UPDATE "restaurants"');
    expect(sql).toContain('GREATEST');
    expect(sql).toContain('RETURNING "lastOrderNumber"');
  });

  it('fails when the restaurant row is missing', async () => {
    const tx = { $queryRaw: jest.fn().mockResolvedValue([]) };
    await expect(claimNextOrderNumber(tx as any, 'gone')).rejects.toThrow();
  });
});

describe('claimOrderStatus (double accept guard)', () => {
  it('writes only while the order is still in the status that was read', async () => {
    const tx = { order: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    await service().claimOrderStatus(tx as any, 'o1', OrderStatus.PENDING, { status: OrderStatus.CONFIRMED });
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', status: OrderStatus.PENDING },
      data: { status: OrderStatus.CONFIRMED },
    });
  });

  it('refuses the second of two simultaneous accepts with 409', async () => {
    const tx = { order: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) } };
    await expect(
      service().claimOrderStatus(tx as any, 'o1', OrderStatus.PENDING, { status: OrderStatus.CONFIRMED }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('chargeOrderCredit', () => {
  function tx(opts: { existing?: boolean; debited?: number; grace?: boolean } = {}) {
    return {
      creditLedger: {
        findFirst: jest.fn().mockResolvedValue(opts.existing ? { id: 'l1' } : null),
        create: jest.fn().mockResolvedValue({}),
      },
      platformSetting: {
        findUnique: jest.fn().mockResolvedValue({ value: { enableGraceCredits: opts.grace !== false } }),
      },
      restaurant: {
        updateMany: jest.fn().mockResolvedValue({ count: opts.debited ?? 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ creditBalance: 9 }),
      },
    };
  }

  it('takes one credit with an idempotency key and a floor in the same update', async () => {
    const t = tx();
    await service().chargeOrderCredit(t as any, 'r1', 'o1');
    expect(t.restaurant.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', creditBalance: { gt: -20 } },
      data: { creditBalance: { decrement: 1 } },
    });
    expect(t.creditLedger.create.mock.calls[0][0].data).toMatchObject({
      delta: -1,
      reason: 'ORDER_CONFIRMED',
      refId: 'o1',
      idempotencyKey: 'ORDER_CONFIRMED:o1',
      balanceAfter: 9,
    });
  });

  it('uses 0 as the floor when grace credits are off', async () => {
    const t = tx({ grace: false });
    await service().chargeOrderCredit(t as any, 'r1', 'o1');
    expect(t.restaurant.updateMany.mock.calls[0][0].where.creditBalance).toEqual({ gt: 0 });
  });

  it('never charges an order twice', async () => {
    const t = tx({ existing: true });
    await service().chargeOrderCredit(t as any, 'r1', 'o1');
    expect(t.restaurant.updateMany).not.toHaveBeenCalled();
    expect(t.creditLedger.create).not.toHaveBeenCalled();
  });

  it('refuses when the balance is at the floor', async () => {
    const t = tx({ debited: 0 });
    await expect(service().chargeOrderCredit(t as any, 'r1', 'o1')).rejects.toBeInstanceOf(BadRequestException);
    expect(t.creditLedger.create).not.toHaveBeenCalled();
  });
});

describe('minAllowedCreditBalance', () => {
  it('is -20 with grace credits (default) and 0 without', () => {
    expect(minAllowedCreditBalance(null)).toBe(-20);
    expect(minAllowedCreditBalance({ enableGraceCredits: false })).toBe(0);
  });
});
