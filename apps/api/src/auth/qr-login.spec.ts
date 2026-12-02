import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

interface Handoff {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdIp: string | null;
  usedIp: string | null;
}

/** Just enough of Prisma for the sign-in code table and users */
function setup(user: any = { id: 'u1', email: 'o@x.test', role: 'ADMIN', passwordHash: 'h', staffProfiles: [] }) {
  const rows: Handoff[] = [];
  let n = 0;
  const prisma: any = {
    loginHandoff: {
      deleteMany: async ({ where }: any) => {
        const before = rows.length;
        for (let i = rows.length - 1; i >= 0; i--) {
          const r = rows[i];
          const old = r.expiresAt < where.OR[0].expiresAt.lt;
          const unusedOfUser = r.userId === where.OR[1].userId && r.usedAt === null;
          if (old || unusedOfUser) rows.splice(i, 1);
        }
        return { count: before - rows.length };
      },
      create: async ({ data }: any) => {
        rows.push({ id: String(++n), usedAt: null, usedIp: null, ...data });
        return rows[rows.length - 1];
      },
      updateMany: async ({ where, data }: any) => {
        const hits = rows.filter(
          (r) => r.tokenHash === where.tokenHash && r.usedAt === null && r.expiresAt > where.expiresAt.gt,
        );
        hits.forEach((r) => Object.assign(r, data));
        return { count: hits.length };
      },
      findUnique: async ({ where }: any) => rows.find((r) => r.tokenHash === where.tokenHash) || null,
    },
    user: { findUnique: async () => user },
  };
  const jwt: any = { sign: (p: any) => `jwt-for-${p.sub}` };
  return { service: new AuthService(prisma, jwt), rows };
}

describe('QR sign-in code', () => {
  it('signs in once, then refuses the same code', async () => {
    const { service } = setup();
    const { token } = await service.createQrLogin('u1');
    const res = await service.redeemQrLogin(token, '1.2.3.4');
    expect(res.accessToken).toBe('jwt-for-u1');
    expect((res.user as any).passwordHash).toBeUndefined();
    await expect(service.redeemQrLogin(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('stores only a hash of the code', async () => {
    const { service, rows } = setup();
    const { token } = await service.createQrLogin('u1');
    expect(rows[0].tokenHash).not.toBe(token);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('refuses an expired code', async () => {
    const { service, rows } = setup();
    const { token } = await service.createQrLogin('u1');
    rows[0].expiresAt = new Date(Date.now() - 1000);
    await expect(service.redeemQrLogin(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('expires after two minutes', async () => {
    const { service } = setup();
    const { expiresAt } = await service.createQrLogin('u1');
    const ms = expiresAt.getTime() - Date.now();
    expect(ms).toBeGreaterThan(110_000);
    expect(ms).toBeLessThanOrEqual(120_000);
  });

  it('refuses a made-up code', async () => {
    const { service } = setup();
    await expect(service.redeemQrLogin('x'.repeat(43))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('only the newest code of a user works', async () => {
    const { service } = setup();
    const first = await service.createQrLogin('u1');
    const second = await service.createQrLogin('u1');
    await expect(service.redeemQrLogin(first.token)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.redeemQrLogin(second.token)).resolves.toBeDefined();
  });

  it('two phones scanning together: only one gets in', async () => {
    const { service } = setup();
    const { token } = await service.createQrLogin('u1');
    const results = await Promise.allSettled([service.redeemQrLogin(token), service.redeemQrLogin(token)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('does not sign in a deactivated staff member', async () => {
    const { service } = setup({
      id: 's1', email: 's@x.test', role: 'STAFF', passwordHash: 'h',
      staffProfiles: [{ isActive: false }],
    });
    const { token } = await service.createQrLogin('s1');
    await expect(service.redeemQrLogin(token)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('does not sign in a deleted account', async () => {
    const { service } = setup({ id: 'u1', email: 'o@x.test', role: 'ADMIN', isDeleted: true, staffProfiles: [] });
    const { token } = await service.createQrLogin('u1');
    await expect(service.redeemQrLogin(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
