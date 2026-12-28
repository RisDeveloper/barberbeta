export const dynamic = "force-dynamic";
import { prisma } from "@/lib/db"; import { requireUser, handle } from "@/lib/session"; import { resolveRange, csvEsc, type SP } from "@/lib/range"; import { TZ } from "@/lib/owner"; import { st } from "@/lib/labels"; import { xlsx } from "@/lib/xlsx"; import { hm, dt } from "@/lib/time";
export const GET = (req: Request) => handle(async () => {
  await requireUser(["OWNER"]); const sp: SP = Object.fromEntries(new URL(req.url).searchParams), { gte, lt } = resolveRange(sp, TZ), br = sp.branch ? { branchId: sp.branch } : {}, emp = sp.employee || ""; let head: string[], data: unknown[][];
  if (sp.type === "attendance") {
    const r = await prisma.attendanceRecord.findMany({ where: { ...br, checkInAt: { gte, lt }, ...(emp && { userId: emp }) }, include: { user: { select: { name: true } }, branch: { select: { name: true } } }, orderBy: { checkInAt: "asc" }, take: 50000 });
    head = ["Cabang", "Karyawan", "Tanggal", "Masuk", "Keluar", "Status"]; data = r.map((x) => [x.branch.name, x.user.name, x.workDate, hm(x.checkInAt, TZ), hm(x.checkOutAt, TZ), st(x.status)]);
  } else if (sp.type === "commissions") {
    const r = await prisma.commission.findMany({ where: { createdAt: { gte, lt }, ...(sp.branch && { transaction: { branchId: sp.branch } }), ...(emp && { userId: emp }) }, include: { user: { select: { name: true } }, transaction: { select: { publicId: true, branch: { select: { name: true } } } } }, orderBy: { createdAt: "asc" }, take: 50000 });
    head = ["Cabang", "Transaksi", "Karyawan", "Jumlah Rp", "Status", "Tanggal"]; data = r.map((x) => [x.transaction.branch.name, x.transaction.publicId, x.user.name, x.amountRp, st(x.status), dt(x.createdAt, TZ)]);
  } else if (sp.type === "finance") {
    const w = { date: { gte, lt }, ...br }, [i, e] = await Promise.all([emp ? Promise.resolve([]) : prisma.incomeRecord.findMany({ where: w, take: 50000 }), prisma.expenseRecord.findMany({ where: { ...w, ...(emp && { userId: emp }) }, include: { user: { select: { name: true } } }, take: 50000 })]);
    head = ["Jenis", "Tanggal", "Kategori", "Deskripsi", "Karyawan", "Jumlah Rp", "Pembayaran", "Dibatalkan", "Alasan pembatalan"]; data = [...i.map((x) => ["pendapatan", ...f(x)]), ...e.map((x) => ["pengeluaran", ...f(x, x.user?.name ?? "")])];
    function f(x: any, who = "") { return [x.date.toLocaleDateString("en-CA", { timeZone: TZ }), x.category, x.description, who, x.amountRp, x.paymentMethod, x.voidedAt ? "ya" : "", x.voidReason]; }
  } else {
    const r = await prisma.transaction.findMany({ where: { ...br, createdAt: { gte, lt }, ...(emp && { OR: [{ artistId: emp }, { cashierId: emp }] }), ...(sp.metode && { paymentMethod: sp.metode }) }, include: { branch: { select: { name: true } }, cashier: { select: { name: true } }, artist: { select: { name: true } } }, orderBy: { createdAt: "asc" }, take: 50000 });
    head = ["ID", "Cabang", "Tanggal", "Kasir", "Barber", "Layanan", "Metode", "Total Rp", "Tunai Rp", "Kembalian Rp", "Status"]; data = r.map((x) => [x.publicId, x.branch.name, dt(x.createdAt, TZ), x.cashier.name, x.barberNames || x.artist.name, x.serviceName, x.paymentMethod, x.totalRp, x.cashReceivedRp, x.changeRp, st(x.status)]);
  }
  if (sp.format === "csv") {
    const body = "\uFEFF" + [head, ...data].map((r) => r.map(csvEsc).join(";")).join("\r\n");
    return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${sp.type ?? "transactions"}.csv"` } });
  }
  const name = sp.type ?? "transactions", bytes = xlsx(head, data);
  return new Response(new Blob([bytes as unknown as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), { headers: { "Content-Disposition": `attachment; filename="${name}.xlsx"` } });
});
