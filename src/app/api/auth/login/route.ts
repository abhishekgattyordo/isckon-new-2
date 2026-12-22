import { NextRequest, NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/services/userService';
import { createSessionToken, attachSessionCookie } from '../../../../lib/serverAuth';
import { formatApiError } from '../../../../lib/prisma';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: 'Email and password are required.' },
        { status: 400 }
      );
    }

    const result = await authenticateUser(email, password);
    if (!result.ok) {
      return NextResponse.json(
        { success: false, dbConnected: true, error: result.error },
        { status: result.status }
      );
    }

    const token = createSessionToken({
      userId: result.user.id,
      email: result.user.email,
      role: result.user.role,
      branchId: result.user.branchId,
    });

    const response = NextResponse.json(
      {
        success: true,
        dbConnected: true,
        user: result.user,
        token,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );

    attachSessionCookie(response, token, req);
    return response;
  } catch (error) {
    const formatted = formatApiError(error, 'Authentication failed.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
