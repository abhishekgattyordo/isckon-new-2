import { NextRequest, NextResponse } from 'next/server';
import { getReportsSummary } from '@/lib/services/reportService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const branchId = url.searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const reportData = await getReportsSummary(branchId);
    return NextResponse.json(reportData);
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to generate reports summary.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
