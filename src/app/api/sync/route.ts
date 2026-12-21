import { NextResponse } from 'next/server';
import { verifyDatabaseConnection } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function POST() {
  const check = await verifyDatabaseConnection();

  if (!check.connected) {
    return NextResponse.json(
      {
        success: false,
        dbConnected: false,
        database: 'unavailable',
        error: check.error || 'PostgreSQL database is unavailable. Client cache sync rejected.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    {
      success: true,
      dbConnected: true,
      database: check.database,
      message: 'PostgreSQL is the active source of truth; client cache sync skipped.',
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
