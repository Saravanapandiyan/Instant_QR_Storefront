import { packAmounts, sessionMatchesPack, CreditsService } from './credits.service';

const pack = { priceInr: '499.00', priceUsd: '5.99' };

describe('credit pack payment checks', () => {
  it('lists only currencies the pack has a price for', () => {
    expect(packAmounts(pack)).toEqual({ inr: 49900, usd: 599 });
    expect(packAmounts({ priceInr: 199, priceUsd: 0 })).toEqual({ inr: 19900 });
  });

  it('accepts a paid session with the pack amount and currency', () => {
    expect(sessionMatchesPack({ payment_status: 'paid', amount_total: 49900, currency: 'inr' }, pack)).toBe(true);
    expect(sessionMatchesPack({ payment_status: 'paid', amount_total: 599, currency: 'usd' }, pack)).toBe(true);
  });

  it('refuses unpaid, wrong amount or unpriced currency', () => {
    expect(sessionMatchesPack({ payment_status: 'unpaid', amount_total: 49900, currency: 'inr' }, pack)).toBe(false);
    expect(sessionMatchesPack({ payment_status: 'paid', amount_total: 100, currency: 'inr' }, pack)).toBe(false);
    expect(sessionMatchesPack({ payment_status: 'paid', amount_total: 49900, currency: 'eur' }, pack)).toBe(false);
    expect(sessionMatchesPack({ payment_status: 'paid', amount_total: 0, currency: 'usd' }, { priceInr: 1, priceUsd: 0 })).toBe(false);
  });
});

describe('Stripe return URL', () => {
  const service = new CreditsService({} as any, {} as any);

  it('uses the asked-for billing page on the same origin', () => {
    expect(service.resolveReturnUrl('https://app.example.com/owner/billing', 'https://app.example.com')).toBe(
      'https://app.example.com/owner/billing',
    );
  });

  it('falls back to /owner/billing for another origin or no return URL', () => {
    expect(service.resolveReturnUrl('https://evil.example/owner/billing', 'https://app.example.com')).toBe(
      'https://app.example.com/owner/billing',
    );
    expect(service.resolveReturnUrl(undefined, 'https://app.example.com')).toBe('https://app.example.com/owner/billing');
  });
});
