import { NextResponse } from 'next/server';
import { getPrismaClient, verifyDatabaseConnection, sanitizeDbErrorMessage } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  const startTime = Date.now();
  const check = await verifyDatabaseConnection();
  const latencyMs = Date.now() - startTime;

  if (!check.connected) {
    return NextResponse.json(
      {
        connected: false,
        dbConnected: false,
        status: 'Disconnected',
        engine: 'PostgreSQL',
        orm: 'Prisma Client',
        database: check.database,
        host: check.host,
        message: check.error || 'PostgreSQL database is unreachable.',
        latencyMs,
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const db = getPrismaClient();
    const [userCount, productCount, branchCount, orderCount, inwardCount] = await Promise.all([
      db.user.count(),
      db.product.count(),
      db.branch.count(),
      db.pOSOrder.count(),
      db.materialInwardNote.count(),
    ]);

    return NextResponse.json(
      {
        connected: true,
        dbConnected: true,
        status: 'Connected',
        engine: 'PostgreSQL',
        orm: 'Prisma Client',
        database: check.database,
        host: check.host,
        latencyMs,
        serverTime: check.serverTime,
        counts: {
          users: userCount,
          products: productCount,
          branches: branchCount,
          orders: orderCount,
          inwards: inwardCount,
        },
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        connected: false,
        dbConnected: false,
        status: 'Connection Error',
        engine: 'PostgreSQL',
        orm: 'Prisma Client',
        database: check.database,
        host: check.host,
        message: sanitizeDbErrorMessage(error),
        latencyMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
