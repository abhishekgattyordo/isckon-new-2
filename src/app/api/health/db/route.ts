import { NextResponse } from 'next/server';
import { verifyDatabaseConnection } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  const check = await verifyDatabaseConnection();

  if (!check.connected) {
    return NextResponse.json(
      {
        success: false,
        dbConnected: false,
        database: 'unavailable',
        provider: 'postgresql',
        host: check.host,
        error: check.error || 'PostgreSQL database connection failed.',
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    {
      success: true,
      dbConnected: true,
      database: check.database,
      provider: 'postgresql',
      host: check.host,
      serverTime: check.serverTime,
      timestamp: new Date().toISOString(),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
