/** Rounds to paise/cents exactly like the API does (apps/api orders.service) */
export function roundMoney(x: number): number {
  return Math.round(x * 100) / 100;
}

/** 299 -> "299", 299.7 -> "299.70" (never 299.70000000000005) */
export function formatMoney(amount: number | string | null | undefined): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '0';
  const r = roundMoney(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}

/** Tax and total for a subtotal, the same way the server charges them */
export function computeOrderTotals(subtotal: number, taxRate: number): { subtotal: number; tax: number; total: number } {
  const tax = taxRate > 0 ? Math.round(subtotal * (taxRate / 100) * 100) / 100 : 0;
  const total = Math.round((subtotal + tax) * 100) / 100;
  return { subtotal, tax, total };
}

/** UPI payment link. UPI only moves Indian rupees, so cu is always INR. */
export function buildUpiLink(opts: { upiId: string; payeeName: string; amount: number; note: string }): string {
  const params = [
    `pa=${encodeURIComponent(opts.upiId)}`,
    `pn=${encodeURIComponent(opts.payeeName)}`,
    `am=${roundMoney(opts.amount).toFixed(2)}`,
    'cu=INR',
    `tn=${encodeURIComponent(opts.note)}`,
  ];
  return `upi://pay?${params.join('&')}`;
}
