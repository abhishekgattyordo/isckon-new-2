import React from 'react';
import { notFound } from 'next/navigation';
import CatchAllPageClient from '@/components/CatchAllPageClient';
import { ModuleType } from '@/types';

export const dynamic = 'force-dynamic';

const VALID_MODULES: ReadonlyArray<ModuleType | 'audit'> = [
  'dashboard',
  'pos',
  'inward',
  'suppliers',
  'products',
  'inventory',
  'branch_transfer',
  'stock_audit',
  'warehouse_config',
  'barcode',
  'events',
  'discount_ledger',
  'reports',
  'users',
  'settings',
  'audit',
  'recycle_bin'
];

export default async function ModulePage({
  params
}: {
  params: Promise<{ module: string }>;
}) {
  const { module } = await params;
  if (!VALID_MODULES.includes(module as ModuleType | 'audit')) {
    notFound();
  }
  return <CatchAllPageClient initialModule={module as ModuleType | 'audit'} />;
}
