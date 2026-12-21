import { NextRequest, NextResponse } from 'next/server';
import { getSettings, updateSettings } from '@/lib/services/settingsService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const settings = await getSettings();
    return NextResponse.json({ success: true, dbConnected: true, settings });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch system settings.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const settings = await updateSettings(body);
    return NextResponse.json({ success: true, dbConnected: true, settings });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update system settings.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
