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

const globalForPrisma = globalThis as unknown as {
  __iskconPrisma: PrismaClient | undefined;
  __iskconPrismaUrl: string | undefined;
  lastDbErrorLogAt?: number;
};

export function isValidPostgresUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return trimmed.startsWith('postgresql://') || trimmed.startsWith('postgres://');
}

export function sanitizeDbErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || 'Database error');
  const lines = raw
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
  const rootLine =
    lines.find(l =>
      /FATAL:|EMAXCONNSESSION|max clients|Error querying the database|Can't reach database|Timed out fetching|P10\d\d|P20\d\d|Unique constraint/i.test(
        l
      )
    ) || lines.join(' | ');
  return (rootLine || raw)
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://***')
    .slice(0, 400)
    .trim();
}

function applySafePoolParams(rawUrl?: string): string | undefined {
  if (!rawUrl || !isValidPostgresUrl(rawUrl)) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    const isSupabasePooler = parsed.hostname.includes('pooler.supabase.com');
    const isTransactionMode = parsed.port === '6543';

    if (isSupabasePooler && isTransactionMode) {
      if (!parsed.searchParams.has('pgbouncer')) {
        parsed.searchParams.set('pgbouncer', 'true');
      }
      if (!parsed.searchParams.has('connection_limit')) {
        parsed.searchParams.set('connection_limit', '1');
      }
      if (!parsed.searchParams.has('pool_timeout')) {
        parsed.searchParams.set('pool_timeout', '10');
      }
    } else {
      if (!parsed.searchParams.has('connection_limit')) {
        parsed.searchParams.set('connection_limit', '2');
      }
      if (!parsed.searchParams.has('pool_timeout')) {
        parsed.searchParams.set('pool_timeout', '20');
      }
      if (!parsed.searchParams.has('connect_timeout')) {
        parsed.searchParams.set('connect_timeout', '15');
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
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
        return applySafePoolParams(fileUrl);
      }
      if (!envFallback && fileUrl) {
        return applySafePoolParams(fileUrl);
      }
    }
  } catch {
    // Fall back to process.env if .env cannot be read
  }
  return applySafePoolParams(envFallback);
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
    code === 'P2024' ||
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
    msg.includes('EMAXCONNSESSION') ||
    msg.includes('max clients reached') ||
    msg.includes('Max client connections reached') ||
    msg.includes('too many clients') ||
    msg.includes('remaining connection slots are reserved') ||
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('Connection refused') ||
    msg.includes('Authentication failed') ||
    msg.includes('authentication failed') ||
    msg.includes('Timed out fetching a new connection')
  );
}

export async function withDbRetry<T>(fn: () => Promise<T>, retries = 2, delayMs = 250): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String((err as any)?.message || '');
      const isTransientPoolErr =
        msg.includes('EMAXCONNSESSION') ||
        msg.includes('max clients reached') ||
        msg.includes('Max client connections reached') ||
        msg.includes('too many clients') ||
        msg.includes('Timed out fetching a new connection') ||
        (err as any)?.code === 'P2024';
      if (!isTransientPoolErr || attempt === retries) {
        throw err;
      }
      await new Promise(resolve => setTimeout(resolve, delayMs * (attempt + 1)));
    }
  }
  throw lastErr;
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

  if (!globalForPrisma.__iskconPrisma || globalForPrisma.__iskconPrismaUrl !== url) {
    if (globalForPrisma.__iskconPrisma && globalForPrisma.__iskconPrismaUrl !== url) {
      globalForPrisma.__iskconPrisma.$disconnect().catch(() => {});
    }
    globalForPrisma.__iskconPrisma = new PrismaClient({
      datasources: {
        db: { url },
      },
      log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    });
    globalForPrisma.__iskconPrismaUrl = url;
  }

  return globalForPrisma.__iskconPrisma;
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
