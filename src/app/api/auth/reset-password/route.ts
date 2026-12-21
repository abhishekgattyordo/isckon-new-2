import { NextRequest, NextResponse } from 'next/server';
import { resetUserPasswordService } from '../../../../lib/services/userService';
import { verifyConstantTimeSecret } from '../../../../lib/serverAuth';
import { formatApiError } from '../../../../lib/prisma';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const configuredPin = process.env.TEMPLE_SECURITY_PIN?.trim();
    if (!configuredPin) {
      return NextResponse.json(
        {
          success: false,
          error: 'Password reset PIN is not configured on the server (TEMPLE_SECURITY_PIN).',
        },
        { status: 503 }
      );
    }

    const body = await req.json();
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
    const securityPin = typeof body?.securityPin === 'string' ? body.securityPin.trim() : '';

    if (!email || !newPassword || !securityPin) {
      return NextResponse.json(
        { success: false, error: 'Email, security PIN, and new password are required.' },
        { status: 400 }
      );
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { success: false, error: 'New password must be at least 6 characters long.' },
        { status: 400 }
      );
    }

    if (!verifyConstantTimeSecret(securityPin, configuredPin)) {
      return NextResponse.json(
        { success: false, error: 'Invalid Temple Security PIN. Authorization denied.' },
        { status: 403 }
      );
    }

    const updatedUser = await resetUserPasswordService(email, newPassword);
    if (!updatedUser) {
      return NextResponse.json(
        { success: false, dbConnected: true, error: `No active user account found for ${email}.` },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { success: true, dbConnected: true, user: updatedUser },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to reset user password.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
