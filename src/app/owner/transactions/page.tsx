import { Fragment } from "react";
import { prisma } from "@/lib/db"; import { ownerCtx, TZ } from "@/lib/owner"; import { resolveRange, qs, type SP } from "@/lib/range"; import { countTransactionUnits } from "@/lib/tx-units"; import { lineNameMaps, txLines } from "@/lib/tx-lines"; import RangeFilter from "@/components/RangeFilter"; import BranchSel from "@/components/BranchSel"; import { F } from "@/components/F"; import { dt, rp } from "@/lib/time"; import { st } from "@/lib/labels";
export const dynamic = "force-dynamic";
const ST = ["COMPLETED", "CANCELLED", "REFUNDED"] as const, PAGE = 20;
export default async function All({ searchParams: sp }: { searchParams: SP }) {
  await ownerCtx(); const { gte, lt } = resolveRange(sp, TZ), pg = Math.max(1, +(sp.page ?? 1) || 1), status = ST.find((s) => s === sp.status);
  const where = { createdAt: { gte, lt }, ...(sp.branch && { branchId: sp.branch }), ...(sp.cashier && { cashierId: sp.cashier }), ...(sp.artist && { OR: [{ artistId: sp.artist }, { artistIds: { has: sp.artist } }] }), ...(status && { status }),
    ...(sp.service && { serviceName: { contains: sp.service, mode: "insensitive" as const } }), ...(sp.metode && { paymentMethod: sp.metode }), ...(sp.q && { publicId: { contains: sp.q, mode: "insensitive" as const } }) };
  const [total, units, rows, staff] = await Promise.all([prisma.transaction.count({ where }), countTransactionUnits(where), prisma.transaction.findMany({ where, orderBy: { createdAt: "desc" }, skip: (pg - 1) * PAGE, take: PAGE,
    include: { branch: { select: { name: true } }, cashier: { select: { name: true } }, artist: { select: { name: true } } } }), prisma.user.findMany({ where: { role: { in: ["CASHIER", "EMPLOYEE"] } }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } })]);
  const names = await lineNameMaps(rows);
  const opt = (r: string) => [["", "Semua"], ...staff.filter((s) => s.role === r).map((s) => [s.id, s.name])] as [string, string][];
  const fmt = (d: Date) => d.toLocaleDateString("id-ID", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" });
  return (<><h1>Semua Transaksi</h1><RangeFilter sp={sp}><BranchSel sp={sp} /><F l="Kasir" n="cashier" d={sp.cashier} o={opt("CASHIER")} /><F l="Barber" n="artist" d={sp.artist} o={opt("EMPLOYEE")} /><F l="Layanan" n="service" d={sp.service} /><F l="Pembayaran" n="metode" d={sp.metode} o={[["", "Semua"], ["Tunai", "Tunai"], ["QRIS", "QRIS"]]} />
    <F l="Status" n="status" d={sp.status} o={[["", "Semua"], ...ST.map((s) => [s, st(s)] as [string, string])]} /><F l="Cari ID" n="q" d={sp.q} /></RangeFilter>
    <div className="portal" style={{ margin: "0 0 12px" }}>Periode: {fmt(gte)} – {fmt(new Date(+lt - 1))} · {units} transaksi · {total} nota</div>
    <div className="card"><table><thead><tr><th>ID</th><th>Cabang</th><th>Tanggal</th><th>Kasir</th><th>Barber</th><th>Layanan</th><th>Metode</th><th>Total</th><th>Tunai</th><th>Kembalian</th><th>Status</th></tr></thead><tbody>
      {rows.map((t) => { const lines = txLines(t, names.serviceNames, names.artistNames); return (<Fragment key={t.id}>{lines.map((line, i) => (<tr key={line.key}>
        {i === 0 && <td rowSpan={lines.length}>{t.publicId}</td>}
        {i === 0 && <td rowSpan={lines.length}>{t.branch.name}</td>}
        {i === 0 && <td rowSpan={lines.length}>{dt(t.createdAt, TZ)}</td>}
        {i === 0 && <td rowSpan={lines.length}>{t.cashier.name}</td>}
        <td>{line.barber}</td><td>{line.service}</td>
        {i === 0 && <><td rowSpan={lines.length}>{t.paymentMethod}</td><td rowSpan={lines.length}>{rp(t.totalRp)}</td><td rowSpan={lines.length}>{rp(t.cashReceivedRp)}</td><td rowSpan={lines.length}>{rp(t.changeRp)}</td><td rowSpan={lines.length}><span className={"pill " + (t.status === "COMPLETED" ? "ok" : "bad")}>{st(t.status)}</span></td></>}
      </tr>))}</Fragment>); })}
      {!rows.length && <tr><td colSpan={11}>Belum ada transaksi.</td></tr>}</tbody></table></div>
    <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center" }}>{pg > 1 && <a href={qs(sp, { page: String(pg - 1) })}>← Sebelumnya</a>}<span className="portal" style={{ margin: 0 }}>Halaman {pg} dari {Math.max(1, Math.ceil(total / PAGE))} · {units} transaksi · {total} nota</span>{pg * PAGE < total && <a href={qs(sp, { page: String(pg + 1) })}>Berikutnya →</a>}</div></>);
}
