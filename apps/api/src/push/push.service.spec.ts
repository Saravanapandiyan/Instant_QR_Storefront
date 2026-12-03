import { OrderStatus } from '@prisma/client';
import { PushService } from './push.service';

function setup() {
  const prisma: any = {
    orderPushWatch: {
      findMany: jest.fn().mockResolvedValue([{ token: 'tok-aaaaaaaaaaaaaaaaaaaaaaaa', link: '/r/demo' }]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const service = new PushService(prisma);
  const send = jest.fn().mockResolvedValue({ responses: [{ success: true }], failureCount: 0 });
  (service as any).messaging = { sendEachForMulticast: send };
  return { service, send };
}

const order = {
  id: 'o1',
  orderNumber: 12,
  restaurantId: 'r1',
  branchId: 'b1',
  orderType: 'TAKEAWAY',
  status: OrderStatus.READY,
  restaurant: { name: 'Saravana Bhavan', logoUrl: '/uploads/logo.png' },
};

describe('PushService customer notifications', () => {
  it('names the restaurant and the order number', async () => {
    const { service, send } = setup();
    await service.notifyCustomer(order);
    const data = send.mock.calls[0][0].data;
    expect(data.title).toBe('Saravana Bhavan');
    expect(data.body).toBe('Your order #12 is ready. Please collect it at the counter.');
    expect(data.icon).toBe('/uploads/logo.png');
    expect(data.link).toBe('/r/demo');
    expect(data.audience).toBe('customer');
  });

  it('leaves out unsafe logo addresses and never sends empty values', async () => {
    const { service, send } = setup();
    await service.notifyCustomer({ ...order, status: OrderStatus.CANCELLED, cancelReason: null, restaurant: { name: 'X', logoUrl: 'javascript:alert(1)' } });
    const data = send.mock.calls[0][0].data;
    expect(data.icon).toBeUndefined();
    expect(data.body).toBe('Order #12 was cancelled. Please speak to the restaurant staff.');
    expect(Object.values(data).every((v) => typeof v === 'string' && v !== '')).toBe(true);
  });
});
