import { prisma } from "./db";
import type { BackupScope } from "./backup";

const asJson = (v: unknown) => JSON.parse(JSON.stringify(v));
const asDate = (v: unknown) => (v ? new Date(String(v)) : null);

export async function snapshot(scopes: BackupScope[], branchId?: string) {
  const where = branchId ? { branchId } : {};
  const payload: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  if (scopes.includes("transactions")) {
    const rows = await prisma.transaction.findMany({ where, include: { commissions: true }, orderBy: { createdAt: "asc" } });
    payload.transactions = rows.map(({ commissions, ...t }) => t);
    payload.commissions = rows.flatMap((t) => t.commissions);
    counts.transactions = rows.length;
    counts.commissions = payload.commissions.length;
  }
  if (scopes.includes("incomes")) {
    const rows = await prisma.incomeRecord.findMany({ where, orderBy: { date: "asc" } });
    payload.incomes = rows;
    counts.incomes = rows.length;
  }
  if (scopes.includes("expenses")) {
    const rows = await prisma.expenseRecord.findMany({ where, orderBy: { date: "asc" } });
    payload.expenses = rows;
    counts.expenses = rows.length;
  }
  if (scopes.includes("attendance")) {
    const rows = await prisma.attendanceRecord.findMany({ where, orderBy: { checkInAt: "asc" } });
    payload.attendance = rows;
    counts.attendance = rows.length;
  }
  return { payload: asJson(payload), counts };
}

export type CreateBackupInput = {
  scopes: BackupScope[];
  branchId?: string;
  branchName?: string | null;
  name: string;
  note?: string | null;
  createdById: string;
  reset: boolean;
};

export async function createBackup(input: CreateBackupInput) {
  const { payload, counts } = await snapshot(input.scopes, input.branchId);
  return prisma.$transaction(async (db) => {
    const created = await db.dataBackup.create({
      data: {
        name: input.name,
        note: input.note ?? null,
        scopes: input.scopes,
        counts,
        payload,
        branchId: input.branchId ?? null,
        branchName: input.branchName ?? null,
        createdById: input.createdById,
      },
    });
    if (input.reset) {
      const where = input.branchId ? { branchId: input.branchId } : {};
      if (input.scopes.includes("transactions")) {
        await db.commission.deleteMany({ where: input.branchId ? { transaction: { branchId: input.branchId } } : {} });
        await db.transaction.deleteMany({ where });
      }
      if (input.scopes.includes("incomes")) await db.incomeRecord.deleteMany({ where });
      if (input.scopes.includes("expenses")) await db.expenseRecord.deleteMany({ where });
      if (input.scopes.includes("attendance")) await db.attendanceRecord.deleteMany({ where });
    }
    await db.auditLog.create({
      data: {
        actorId: input.createdById,
        action: input.reset ? "DATA_RESET" : "DATA_BACKUP",
        entity: "DataBackup",
        entityId: created.id,
        meta: { scopes: input.scopes, counts, branchId: input.branchId ?? null, name: input.name },
      },
    });
    return created;
  });
}

export async function restoreBackupData(id: string, actorId: string) {
  const b = await prisma.dataBackup.findUnique({ where: { id } });
  if (!b) return null;
  const p = (b.payload && typeof b.payload === "object" ? b.payload : {}) as Record<string, any[]>;
  await prisma.$transaction(async (db) => {
    if (p.transactions?.length) {
      await db.transaction.createMany({ data: p.transactions.map((t) => ({ ...t, createdAt: asDate(t.createdAt)! })), skipDuplicates: true });
    }
    if (p.commissions?.length) {
      await db.commission.createMany({ data: p.commissions.map((c) => ({ ...c, createdAt: asDate(c.createdAt)! })), skipDuplicates: true });
    }
    if (p.incomes?.length) {
      await db.incomeRecord.createMany({ data: p.incomes.map((x) => ({ ...x, date: asDate(x.date)!, voidedAt: asDate(x.voidedAt), createdAt: asDate(x.createdAt)! })), skipDuplicates: true });
    }
    if (p.expenses?.length) {
      await db.expenseRecord.createMany({ data: p.expenses.map((x) => ({ ...x, date: asDate(x.date)!, voidedAt: asDate(x.voidedAt), createdAt: asDate(x.createdAt)! })), skipDuplicates: true });
    }
    if (p.attendance?.length) {
      await db.attendanceRecord.createMany({ data: p.attendance.map((x) => ({ ...x, checkInAt: asDate(x.checkInAt)!, checkOutAt: asDate(x.checkOutAt) })), skipDuplicates: true });
    }
    await db.dataBackup.update({ where: { id }, data: { restoredAt: new Date(), restoreCount: { increment: 1 } } });
    await db.auditLog.create({ data: { actorId, action: "DATA_RESTORE", entity: "DataBackup", entityId: id, meta: { name: b.name, scopes: b.scopes } } });
  });
  return b;
}
