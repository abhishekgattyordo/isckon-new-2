import crypto from 'crypto';

const SCRYPT_PREFIX = 'scrypt:';
const KEY_LENGTH = 64;

export function isPasswordHashed(stored?: string | null): boolean {
  return Boolean(stored && stored.startsWith(SCRYPT_PREFIX));
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, KEY_LENGTH).toString('hex');
  return `${SCRYPT_PREFIX}${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash?: string | null): boolean {
  if (!password || !storedHash) return false;

  if (storedHash.startsWith(SCRYPT_PREFIX)) {
    const rest = storedHash.slice(SCRYPT_PREFIX.length);
    const parts = rest.split(':');
    if (parts.length !== 2) return false;
    const [salt, hexHash] = parts;
    if (!salt || !hexHash) return false;

    const expectedBuf = Buffer.from(hexHash, 'hex');
    const actualBuf = crypto.scryptSync(password, salt, expectedBuf.length || KEY_LENGTH);
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  // Legacy plaintext password comparison in constant time
  const inputBuf = Buffer.from(password, 'utf8');
  const storedBuf = Buffer.from(storedHash, 'utf8');
  if (inputBuf.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(inputBuf, storedBuf);
}
