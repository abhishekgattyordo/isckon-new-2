import { NextResponse } from 'next/server';
import { clearSessionCookie } from '../../../../lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function POST() {
  const response = NextResponse.json(
    { success: true },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
  clearSessionCookie(response);
  return response;
}
