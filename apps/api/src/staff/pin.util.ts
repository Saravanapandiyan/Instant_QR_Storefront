import * as bcrypt from 'bcrypt';

/** Staff POS PINs: 4–6 digits, stored as bcrypt hashes (older rows may still hold the plain PIN) */
export const PIN_PATTERN = /^\d{4,6}$/;

export const isPinHash = (stored: string) => /^\$2[aby]\$/.test(stored);

export async function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, 10);
}

export async function checkPin(input: string, stored: string): Promise<boolean> {
  if (!stored) return false;
  if (isPinHash(stored)) return bcrypt.compare(input, stored);
  return stored.trim() === input;
}
