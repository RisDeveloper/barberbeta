import { redirect } from "next/navigation"; import { getUser } from "./session"; import { portalHome } from "./guard"; import { prisma } from "./db"; import { countTransactionUnits } from "./tx-units";
export const TZ = process.env.DEFAULT_TZ ?? "Asia/Jakarta"; // owner ranges use this; per-branch timezones apply to attendance/POS only
export const INCOME_CATS = ["Pendapatan usaha tambahan", "Penjualan produk", "Pendapatan lain", "Penyesuaian pendapatan operasional"];
export const EXPENSE_CATS = ["Sewa", "Listrik", "Air", "Peralatan", "Perawatan", "Karyawan", "Kasbon", "Insentif", "Bonus", "Perlengkapan", "Pemasaran", "Operasional lain"]; // no "Commission": commissions are counted separately
export const PAY = ["Tunai", "Transfer", "Lainnya"];
export async function ownerCtx() { const u = await getUser(); if (!u) redirect(process.env.AUTH_URL ?? "/auth"); if (u.role !== "OWNER") redirect(portalHome(u.role)); return u; }
/** Operating result = net sales + additional income - recorded expenses - commissions. Refunded/cancelled sales are excluded by status; POS sales and manual income stay separate. */
export async function finance(gte: Date, lt: Date, branchId?: string, userId?: string) {
  const tx = { status: "COMPLETED" as const, createdAt: { gte, lt }, ...(branchId && { branchId }), ...(userId && { OR: [{ artistId: userId }, { artistIds: { has: userId } }, { cashierId: userId }] }) };
  const rec = { voidedAt: null, date: { gte, lt }, ...(branchId && { branchId }) };
  const [s, i, e, c, pm, units] = await Promise.all([prisma.transaction.aggregate({ where: tx, _sum: { totalRp: true } }), prisma.incomeRecord.aggregate({ where: rec, _sum: { amountRp: true } }),
    prisma.expenseRecord.aggregate({ where: { ...rec, ...(userId && { userId }) }, _sum: { amountRp: true } }), prisma.commission.aggregate({ where: { status: { not: "REVERSED" }, transaction: tx, ...(userId && { userId }) }, _sum: { amountRp: true } }),
    prisma.transaction.groupBy({ by: ["paymentMethod"], where: tx, _sum: { totalRp: true } }), countTransactionUnits(tx)]);
  const revenue = s._sum.totalRp ?? 0, income = i._sum.amountRp ?? 0, expense = e._sum.amountRp ?? 0, commission = c._sum.amountRp ?? 0;
  const cash = pm.find((x) => x.paymentMethod === "Tunai")?._sum.totalRp ?? 0, qris = pm.find((x) => x.paymentMethod === "QRIS")?._sum.totalRp ?? 0;
  return { revenue, count: units, income, expense, commission, cash, qris, net: revenue + income - expense - commission };
}
