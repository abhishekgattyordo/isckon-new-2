import { requireDatabase, handlePrismaError } from '../prisma';
import { AuditLog, StockMovement } from '../../types';
import { isGlobalBranchFilter, buildBranchMatchFilter } from './batchService';
import { ensureLocationColumnsSchema } from './zoneService';

export async function getAuditLogs(branchId?: string): Promise<AuditLog[]> {
  try {
    const db = requireDatabase();
    const whereClause: any = {};
    if (!isGlobalBranchFilter(branchId)) {
      whereClause.OR = buildBranchMatchFilter(branchId);
    }

    const logs = await db.auditLog.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { timestamp: 'desc' },
    });

    return logs.map(l => ({
      id: l.id,
      userId: l.userId || undefined,
      staffName: l.staffName,
      role: l.role,
      branch: l.branch || undefined,
      branchId: l.branchId || undefined,
      action: l.action,
      module: l.module,
      referenceNo: l.referenceNo || undefined,
      details: l.details || undefined,
      timestamp: l.timestamp.toISOString(),
    }));
  } catch (error) {
    handlePrismaError('getAuditLogs', error);
  }
}

export async function createAuditLog(
  logData: Omit<AuditLog, 'id' | 'timestamp'>
): Promise<AuditLog> {
  try {
    const db = requireDatabase();
    const id = `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const dbLog = await db.auditLog.create({
      data: {
        id,
        userId: logData.userId,
        staffName: logData.staffName,
        role: logData.role,
        branch: logData.branch,
        branchId: logData.branchId,
        action: logData.action,
        module: logData.module,
        referenceNo: logData.referenceNo,
        details: logData.details,
        timestamp: new Date(),
      },
    });

    return {
      id: dbLog.id,
      userId: dbLog.userId || undefined,
      staffName: dbLog.staffName,
      role: dbLog.role,
      branch: dbLog.branch || undefined,
      branchId: dbLog.branchId || undefined,
      action: dbLog.action,
      module: dbLog.module,
      referenceNo: dbLog.referenceNo || undefined,
      details: dbLog.details || undefined,
      timestamp: dbLog.timestamp.toISOString(),
    };
  } catch (error) {
    handlePrismaError('createAuditLog', error);
  }
}

export async function getStockMovements(branchId?: string): Promise<StockMovement[]> {
  try {
    const db = requireDatabase();
    await ensureLocationColumnsSchema(db);
    const whereClause: any = {};
    if (!isGlobalBranchFilter(branchId)) {
      whereClause.OR = buildBranchMatchFilter(branchId);
    }

    const movements = await db.stockMovement.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { timestamp: 'desc' },
    });

    return movements.map(m => ({
      id: m.id,
      type: m.type as any,
      sku: m.sku,
      productName: m.productName,
      qtyDelta: m.qtyDelta,
      fromZone: m.fromZone || undefined,
      toZone: m.toZone || undefined,
      warehouseId: m.warehouseId || undefined,
      warehouseName: m.warehouseName || undefined,
      rackId: m.rackId || undefined,
      rackName: m.rackName || undefined,
      rackCode: m.rackCode || undefined,
      fromRackName: m.fromRackName || undefined,
      toRackName: m.toRackName || undefined,
      branchId: m.branchId || undefined,
      branchName: m.branchName || undefined,
      timestamp: m.timestamp.toISOString(),
      operator: m.operator || '',
      referenceNo: m.referenceNo || '',
      batchNo: m.batchNo || undefined,
    }));
  } catch (error) {
    handlePrismaError('getStockMovements', error);
  }
}

export async function createStockMovement(
  movData: Omit<StockMovement, 'id' | 'timestamp'>
): Promise<StockMovement> {
  try {
    const db = requireDatabase();
    await ensureLocationColumnsSchema(db);
    const id = `mov-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const dbMov = await db.stockMovement.create({
      data: {
        id,
        type: movData.type,
        sku: movData.sku,
        productName: movData.productName,
        qtyDelta: Number(movData.qtyDelta),
        fromZone: movData.fromZone,
        toZone: movData.toZone,
        warehouseId: movData.warehouseId || null,
        warehouseName: movData.warehouseName || null,
        rackId: movData.rackId || null,
        rackName: movData.rackName || null,
        rackCode: movData.rackCode || null,
        fromRackName: movData.fromRackName || null,
        toRackName: movData.toRackName || null,
        branchId: movData.branchId,
        branchName: movData.branchName,
        timestamp: new Date(),
        operator: movData.operator,
        referenceNo: movData.referenceNo,
        batchNo: movData.batchNo,
      },
    });

    return {
      id: dbMov.id,
      type: dbMov.type as any,
      sku: dbMov.sku,
      productName: dbMov.productName,
      qtyDelta: dbMov.qtyDelta,
      fromZone: dbMov.fromZone || undefined,
      toZone: dbMov.toZone || undefined,
      warehouseId: dbMov.warehouseId || undefined,
      warehouseName: dbMov.warehouseName || undefined,
      rackId: dbMov.rackId || undefined,
      rackName: dbMov.rackName || undefined,
      rackCode: dbMov.rackCode || undefined,
      fromRackName: dbMov.fromRackName || undefined,
      toRackName: dbMov.toRackName || undefined,
      branchId: dbMov.branchId || undefined,
      branchName: dbMov.branchName || undefined,
      timestamp: dbMov.timestamp.toISOString(),
      operator: dbMov.operator || '',
      referenceNo: dbMov.referenceNo || '',
      batchNo: dbMov.batchNo || undefined,
    };
  } catch (error) {
    handlePrismaError('createStockMovement', error);
  }
}
