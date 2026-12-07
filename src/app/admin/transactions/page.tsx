import { Fragment } from "react";
import { prisma } from "@/lib/db"; import { ctx } from "@/lib/admin"; import { resolveRange, qs, type SP } from "@/lib/range"; import { countTransactionUnits } from "@/lib/tx-units"; import { lineNameMaps, txLines } from "@/lib/tx-lines"; import RangeFilter from "@/components/RangeFilter"; import { dt, rp } from "@/lib/time"; import { st } from "@/lib/labels";
const ST = ["COMPLETED", "CANCELLED", "REFUNDED"] as const, PAGE = 20;
export default async function Transactions({ searchParams: sp }: { searchParams: SP }) {
  const { tz, branchId } = await ctx(); const { gte, lt } = resolveRange(sp, tz), pg = Math.max(1, +(sp.page ?? 1) || 1);
  const status = ST.find((s) => s === sp.status);
  const where = { branchId, createdAt: { gte, lt }, ...(status && { status }), ...(sp.metode && { paymentMethod: sp.metode }), ...(sp.artist && { OR: [{ artistId: sp.artist }, { artistIds: { has: sp.artist } }] }), ...(sp.q && { publicId: { contains: sp.q, mode: "insensitive" as const } }) };
  const [total, units, rows] = await Promise.all([prisma.transaction.count({ where }), countTransactionUnits(where), prisma.transaction.findMany({ where, orderBy: { createdAt: "desc" }, skip: (pg - 1) * PAGE, take: PAGE,
    include: { cashier: { select: { name: true } }, artist: { select: { name: true } } } })]);
  const names = await lineNameMaps(rows);
  return (<><h1>Transaksi</h1><RangeFilter sp={sp}>
    <div><label htmlFor="q">Cari ID</label><input id="q" name="q" className="field" style={{ margin: 0 }} defaultValue={sp.q} /></div>
    <div><label htmlFor="status">Status</label><select id="status" name="status" className="field" style={{ margin: 0 }} defaultValue={sp.status ?? ""}><option value="">Semua</option>{ST.map((s) => <option key={s} value={s}>{st(s)}</option>)}</select></div>
    <div><label htmlFor="metode">Pembayaran</label><select id="metode" name="metode" className="field" style={{ margin: 0 }} defaultValue={sp.metode ?? ""}><option value="">Semua</option><option value="Tunai">Tunai</option><option value="QRIS">QRIS</option></select></div></RangeFilter>
    <div className="portal" style={{ margin: "0 0 12px" }}>{units} transaksi · {total} nota</div>
    <div className="card"><table><thead><tr><th>ID</th><th>Tanggal &amp; waktu</th><th>Kasir</th><th>Barber</th><th>Layanan</th><th>Total</th><th>Tunai</th><th>Kembalian</th><th>Pembayaran</th><th>Status</th></tr></thead><tbody>
      {rows.map((t) => { const lines = txLines(t, names.serviceNames, names.artistNames); return (<Fragment key={t.id}>{lines.map((line, i) => (<tr key={line.key}>
        {i === 0 && <td rowSpan={lines.length}><a href={"/admin/transactions/" + t.publicId}>{t.publicId}</a></td>}
        {i === 0 && <td rowSpan={lines.length}>{dt(t.createdAt, tz)}</td>}
        {i === 0 && <td rowSpan={lines.length}>{t.cashier.name}</td>}
        <td>{line.barber}</td><td>{line.service}</td>
        {i === 0 && <><td rowSpan={lines.length}>{rp(t.totalRp)}</td><td rowSpan={lines.length}>{rp(t.cashReceivedRp)}</td><td rowSpan={lines.length}>{rp(t.changeRp)}</td><td rowSpan={lines.length}>{t.paymentMethod}</td><td rowSpan={lines.length}><span className={"pill " + (t.status === "COMPLETED" ? "ok" : "bad")}>{st(t.status)}</span></td></>}
      </tr>))}</Fragment>); })}
      {!rows.length && <tr><td colSpan={10}>Belum ada transaksi.</td></tr>}</tbody></table>
      <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center" }}>{pg > 1 && <a href={qs(sp, { page: String(pg - 1) })}>← Sebelumnya</a>}<span className="portal" style={{ margin: 0 }}>Halaman {pg} dari {Math.max(1, Math.ceil(total / PAGE))} · {units} transaksi · {total} nota</span>{pg * PAGE < total && <a href={qs(sp, { page: String(pg + 1) })}>Berikutnya →</a>}</div></div></>);
}
