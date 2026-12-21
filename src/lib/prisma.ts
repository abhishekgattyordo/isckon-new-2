import { PrismaClient } from '@prisma/client';

const globalForPrisma = global as unknown as {
  prisma: PrismaClient | undefined;
  dbUnreachableUntil?: number;
  lastUnreachableLogAt?: number;
};

export function getPrismaClient(): PrismaClient | null {
  if (!process.env.DATABASE_URL) {
    return null;
  }
  if (!globalForPrisma.prisma) {
    try {
      globalForPrisma.prisma = new PrismaClient({
        log: [],
      });
    } catch {
      markDbUnreachable();
      return null;
    }
  }
  return globalForPrisma.prisma;
}

export function isDbUnreachableError(error: any): boolean {
  if (!error) return false;
  const name = String(error?.name || '');
  const code = String(error?.code || '');
  const msg = String(error?.message || '');
  return (
    name === 'PrismaClientInitializationError' ||
    name === 'PrismaClientRustPanicError' ||
    name === 'DriverAdapterError' ||
    code === 'P1000' ||
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1003' ||
    code === 'P1008' ||
    code === 'P1011' ||
    code === 'P1013' ||
    code === 'P1017' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    msg.includes("Can't reach database server") ||
    msg.includes('PrismaClientInitializationError') ||
    msg.includes('Environment variable not found') ||
    msg.includes('Error validating datasource') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('EHOSTUNREACH') ||
    msg.includes('ENOTFOUND') ||
    msg.includes('ECONNRESET') ||
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('Connection refused') ||
    msg.includes('does not exist') ||
    msg.includes('authentication failed')
  );
}

export function isDbFastBypassActive(): boolean {
  if (!process.env.DATABASE_URL) return true;
  return Boolean(globalForPrisma.dbUnreachableUntil && Date.now() < globalForPrisma.dbUnreachableUntil);
}

export function markDbUnreachable(): void {
  const duration = process.env.VERCEL === '1' ? 15_000 : 30_000;
  globalForPrisma.dbUnreachableUntil = Date.now() + duration;
}

export function canUseDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL) && !isDbFastBypassActive();
}

export function handlePrismaError(context: string, error: unknown): boolean {
  if (isDbUnreachableError(error)) {
    markDbUnreachable();
    const now = Date.now();
    if (!globalForPrisma.lastUnreachableLogAt || now - globalForPrisma.lastUnreachableLogAt > 30_000) {
      globalForPrisma.lastUnreachableLogAt = now;
      console.info(`[DB Fallback] ${context}: PostgreSQL unavailable, using MemoryDb store.`);
    }
    return true;
  }
  const msg = error instanceof Error ? error.message.split('\n')[0] : String(error);
  console.warn(`[DB Fallback] ${context}: ${msg}`);
  return false;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    if (!client) {
      throw new Error('DATABASE_URL environment variable is required to use Prisma database features.');
    }
    return (client as any)[prop];
  }
});
