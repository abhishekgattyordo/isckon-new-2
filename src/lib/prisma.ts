import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

export class DatabaseUnavailableError extends Error {
  status = 503;
  code = 'DATABASE_UNAVAILABLE';

  constructor(message = 'PostgreSQL database is unavailable. Check DATABASE_URL and database network connectivity.') {
    super(message);
    this.name = 'DatabaseUnavailableError';
  }
}

const globalForPrisma = global as unknown as {
  prisma: PrismaClient | undefined;
  prismaUrl: string | undefined;
  lastDbErrorLogAt?: number;
};

export function isValidPostgresUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return trimmed.startsWith('postgresql://') || trimmed.startsWith('postgres://');
}

export function sanitizeDbErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || 'Database error');
  const firstLine = raw.split('\n')[0] || raw;
  return firstLine
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://***')
    .trim();
}

export function resolveDatabaseUrl(): string | undefined {
  const envFallback = process.env.DATABASE_URL?.trim();
  try {
    const envPath = path.join(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
      const fileUrl = parsed.DATABASE_URL?.trim();
      const isPlaceholder =
        !fileUrl ||
        fileUrl.includes('username:password@localhost');
      if (!isPlaceholder) {
        return fileUrl;
      }
      if (!envFallback && fileUrl) {
        return fileUrl;
      }
    }
  } catch {
    // Fall back to process.env if .env cannot be read
  }
  return envFallback;
}

export function getDatabaseTargetInfo(): { configured: boolean; host: string; database: string } {
  const url = resolveDatabaseUrl();
  if (!isValidPostgresUrl(url)) {
    return {
      configured: false,
      host: 'unconfigured',
      database: 'unconfigured',
    };
  }
  try {
    const parsed = new URL(url!);
    const dbName = parsed.pathname.replace(/^\//, '') || 'postgres';
    return {
      configured: true,
      host: parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname,
      database: dbName,
    };
  } catch {
    return {
      configured: true,
      host: 'invalid-url',
      database: 'unknown',
    };
  }
}

export function isDbUnreachableError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof DatabaseUnavailableError) return true;
  const err = error as Record<string, any>;
  const name = String(err?.name || '');
  const code = String(err?.code || '');
  const msg = String(err?.message || '');

  return (
    name === 'PrismaClientInitializationError' ||
    name === 'PrismaClientRustPanicError' ||
    name === 'DriverAdapterError' ||
    code === 'DATABASE_UNAVAILABLE' ||
    code === 'P1000' ||
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1003' ||
    code === 'P1008' ||
    code === 'P1010' ||
    code === 'P1011' ||
    code === 'P1012' ||
    code === 'P1013' ||
    code === 'P1014' ||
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
    msg.includes('Authentication failed') ||
    msg.includes('authentication failed') ||
    msg.includes('Timed out fetching a new connection')
  );
}

export function getPrismaClient(): PrismaClient {
  const url = resolveDatabaseUrl();
  if (!url) {
    throw new DatabaseUnavailableError(
      'DATABASE_URL is not configured in .env. Please provide a valid PostgreSQL connection string.'
    );
  }
  if (!isValidPostgresUrl(url)) {
    throw new DatabaseUnavailableError(
      'Invalid DATABASE_URL configuration in .env. Expected a PostgreSQL connection string (postgresql://...).'
    );
  }

  if (!globalForPrisma.prisma || globalForPrisma.prismaUrl !== url) {
    if (globalForPrisma.prisma && globalForPrisma.prismaUrl !== url) {
      globalForPrisma.prisma.$disconnect().catch(() => {});
    }
    globalForPrisma.prisma = new PrismaClient({
      datasources: {
        db: { url },
      },
      log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    });
    globalForPrisma.prismaUrl = url;
  }

  return globalForPrisma.prisma;
}

export function requireDatabase(): PrismaClient {
  return getPrismaClient();
}

export function canUseDatabase(): boolean {
  return isValidPostgresUrl(resolveDatabaseUrl());
}

export function handlePrismaError(context: string, error: unknown): never {
  const safeMsg = sanitizeDbErrorMessage(error);

  if (isDbUnreachableError(error)) {
    const now = Date.now();
    if (!globalForPrisma.lastDbErrorLogAt || now - globalForPrisma.lastDbErrorLogAt > 15_000) {
      globalForPrisma.lastDbErrorLogAt = now;
      console.error(`[PostgreSQL Unavailable] ${context}: ${safeMsg}`);
    }
    if (error instanceof DatabaseUnavailableError) {
      throw error;
    }
    throw new DatabaseUnavailableError(`PostgreSQL database unavailable (${context}): ${safeMsg}`);
  }

  console.error(`[PostgreSQL Error] ${context}: ${safeMsg}`);
  if (error instanceof Error) {
    throw error;
  }
  throw new Error(safeMsg);
}

export async function verifyDatabaseConnection(): Promise<{
  connected: boolean;
  database: string;
  host: string;
  serverTime?: string;
  error?: string;
}> {
  const info = getDatabaseTargetInfo();
  if (!info.configured) {
    return {
      connected: false,
      database: info.database,
      host: info.host,
      error: 'DATABASE_URL is missing or not a valid PostgreSQL URL.',
    };
  }

  try {
    const client = getPrismaClient();
    const rows = await client.$queryRaw<Array<{ database_name: string; server_time: Date }>>`
      SELECT current_database() AS database_name, now() AS server_time
    `;
    const row = rows?.[0];
    return {
      connected: true,
      database: row?.database_name || info.database,
      host: info.host,
      serverTime: row?.server_time ? new Date(row.server_time).toISOString() : new Date().toISOString(),
    };
  } catch (error) {
    return {
      connected: false,
      database: info.database,
      host: info.host,
      error: sanitizeDbErrorMessage(error),
    };
  }
}

export function getHttpStatusForError(error: unknown): number {
  if (isDbUnreachableError(error)) return 503;
  const err = error as Record<string, any>;
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 600) {
    return err.status;
  }
  if (err?.code === 'P2002') return 409;
  if (err?.code === 'P2025') return 404;
  return 500;
}

export function formatApiError(error: unknown, fallbackMessage = 'Database operation failed.'): {
  status: number;
  body: {
    success: false;
    dbConnected: boolean;
    database: 'unavailable' | 'error';
    error: string;
  };
} {
  const status = getHttpStatusForError(error);
  const unavailable = status === 503 || isDbUnreachableError(error);
  const message = sanitizeDbErrorMessage(error) || fallbackMessage;

  return {
    status,
    body: {
      success: false,
      dbConnected: !unavailable,
      database: unavailable ? 'unavailable' : 'error',
      error: message,
    },
  };
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    return (client as any)[prop];
  },
});
