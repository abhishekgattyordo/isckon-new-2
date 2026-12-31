import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'iskcon_erp_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface SessionPayload {
  userId: string;
  email: string;
  role: string;
  branchId?: string;
  iat: number;
  exp: number;
}

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim() || process.env.AUTH_SECRET?.trim() || process.env.DATABASE_URL?.trim();
  if (configured) return configured;

  return 'iskcon_retail_erp_persistent_fallback_secret_2026';
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64');
}

export function createSessionToken(data: {
  userId: string;
  email: string;
  role: string;
  branchId?: string;
}): string {
  const now = Date.now();
  const payload: SessionPayload = {
    userId: data.userId,
    email: data.email,
    role: data.role,
    branchId: data.branchId,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest();
  return `${encodedPayload}.${toBase64Url(sig)}`;
}

export function verifySessionToken(token?: string | null): SessionPayload | null {
  if (!token || typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    console.warn('[Auth] Token verification failed: malformed token structure');
    return null;
  }

  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) {
    return null;
  }

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encodedPayload)
      .digest();
    const providedSig = fromBase64Url(encodedSig);
    if (expectedSig.length !== providedSig.length || !crypto.timingSafeEqual(expectedSig, providedSig)) {
      console.warn('[Auth] Token verification failed: signature mismatch');
      return null;
    }

    const payload = JSON.parse(fromBase64Url(encodedPayload).toString('utf8')) as SessionPayload;
    if (!payload?.userId || !payload?.email || !payload?.exp) {
      console.warn('[Auth] Token verification failed: missing payload fields');
      return null;
    }
    if (payload.exp <= Date.now()) {
      console.warn('[Auth] Token verification failed: session expired');
      return null;
    }
    return payload;
  } catch {
    console.warn('[Auth] Token verification failed: parse error');
    return null;
  }
}

export function getSessionFromRequest(req: NextRequest): SessionPayload | null {
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearerToken = authHeader.slice(7).trim();
    const verified = verifySessionToken(bearerToken);
    if (verified) {
      return verified;
    }
  }

  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (cookieToken) {
    const verified = verifySessionToken(cookieToken);
    if (verified) {
      return verified;
    }
  }

  return null;
}

export function isHttpsRequest(req?: NextRequest): boolean {
  if (!req) return process.env.NODE_ENV === 'production';
  const origin = (req.headers.get('origin') || '').trim().toLowerCase();
  const referer = (req.headers.get('referer') || '').trim().toLowerCase();
  if (origin.startsWith('https://') || referer.startsWith('https://')) return true;
  const proto = (req.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (proto === 'http') return false;
  return req.nextUrl?.protocol === 'https:';
}

export function isSuperAdminRole(role?: string | null): boolean {
  const norm = (role || '').toLowerCase().trim();
  return norm === 'super admin' || norm === 'administrator' || norm === 'system admin';
}

export function isBranchAdminRole(role?: string | null): boolean {
  const norm = (role || '').toLowerCase().trim();
  return isSuperAdminRole(role) || norm === 'branch admin' || norm === 'store manager';
}

export function isWarehouseManagerOrAdminRole(role?: string | null): boolean {
  const norm = (role || '').toLowerCase().trim();
  return isBranchAdminRole(role) || norm === 'warehouse manager';
}

export function isEventStaffRole(role?: string | null): boolean {
  const norm = (role || '').toLowerCase().trim();
  return (
    norm === 'event staff / stall manager' ||
    norm === 'event staff' ||
    norm === 'stall manager' ||
    norm.includes('event staff') ||
    norm.includes('stall manager')
  );
}

export function attachSessionCookie(res: NextResponse, token: string, req?: NextRequest): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const https = isHttpsRequest(req);
  const cookieAttrs = https
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${token}; Path=/; Max-Age=${maxAge}; ${cookieAttrs}`
  );
}

export function clearSessionCookie(res: NextResponse, req?: NextRequest): void {
  const https = isHttpsRequest(req);
  const cookieAttrs = https
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; ${cookieAttrs}`
  );
}

export function verifyConstantTimeSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    // Perform dummy comparison to keep timing uniform before returning false
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function isSameOriginRequest(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const expectedHost = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim().toLowerCase();
  if (!expectedHost) return true;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

export function resolveDeletedByActor(req: NextRequest, explicitDeletedBy?: string | null): string {
  const cleanExplicit = (explicitDeletedBy || '').trim();
  if (cleanExplicit) return cleanExplicit;
  const headerName = (req.headers.get('x-user-name') || '').trim();
  if (headerName) return headerName;
  const session = getSessionFromRequest(req);
  if (session?.email) return session.email;
  return 'System User';
}

