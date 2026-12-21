import { NextResponse } from 'next/server';
import { buildTemplateWorkbookBuffer } from '@/lib/services/bulkImportService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const buffer = buildTemplateWorkbookBuffer();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="ISKCON_Bulk_Product_Import_Template.xlsx"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to generate Excel template.' },
      { status: 500 }
    );
  }
}
