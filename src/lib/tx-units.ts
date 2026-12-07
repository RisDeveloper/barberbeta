import { Prisma } from "@prisma/client"; import { prisma } from "./db";
type TxUnits = { assignments: Prisma.JsonValue | null; serviceIds: string[] };
/** Number of packages/services sold in a receipt, not number of receipt rows. */
export function unitsOf(tx: TxUnits) {
  const a = tx.assignments;
  if (Array.isArray(a) && a.length) {
    let n = 0;
    for (const x of a) {
      const q = x && typeof x === "object" && !Array.isArray(x) ? Number((x as { qty?: unknown }).qty) : NaN;
      n += Number.isFinite(q) && q > 0 ? Math.floor(q) : 1;
    }
    return n;
  }
  return Math.max(1, tx.serviceIds.length);
}
export async function countTransactionUnits(where: Prisma.TransactionWhereInput) {
  const rows = await prisma.transaction.findMany({ where, select: { assignments: true, serviceIds: true } });
  return rows.reduce((n, r) => n + unitsOf(r), 0);
}
export async function unitsGroupedBy(where: Prisma.TransactionWhereInput, field: "branchId" | "cashierId") {
  const rows = await prisma.transaction.findMany({ where, select: { assignments: true, serviceIds: true, branchId: true, cashierId: true } });
  const out = new Map<string, number>();
  for (const r of rows) out.set(r[field], (out.get(r[field]) ?? 0) + unitsOf(r));
  return out;
}
