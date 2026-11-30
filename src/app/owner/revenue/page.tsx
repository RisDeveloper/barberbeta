import { prisma } from "@/lib/db"; import { ownerCtx, TZ } from "@/lib/owner"; import { resolveRange, type SP } from "@/lib/range"; import RangeFilter from "@/components/RangeFilter"; import BranchSel from "@/components/BranchSel"; import Tbl from "@/components/Tbl"; import { localParts, rp } from "@/lib/time";
export default async function Revenue({ searchParams: sp }: { searchParams: SP }) {
  await ownerCtx(); const { gte, lt } = resolveRange(sp, TZ), where = { status: "COMPLETED" as const, createdAt: { gte, lt }, ...(sp.branch && { branchId: sp.branch }) };
  const g = (by: any) => (prisma.transaction.groupBy as any)({ by: [by], where, _sum: { totalRp: true }, _count: true });
  const rows: { createdAt: Date; totalRp: number; artistId: string; artistIds: string[] }[] = []; const PAGE = 1000; let skip = 0;
  while (true) { const batch = await prisma.transaction.findMany({ where, select: { createdAt: true, totalRp: true, artistId: true, artistIds: true }, take: PAGE, skip }); rows.push(...batch); if (batch.length < PAGE) break; skip += PAGE; }
  const [byB, byC, byS, users, branches] = await Promise.all([g("branchId"), g("cashierId"), g("serviceName"), prisma.user.findMany({ select: { id: true, name: true } }), prisma.branch.findMany({ select: { id: true, name: true } })]);
  const artistTotals = new Map<string, { _count: number; total: number }>();
  for (const r of rows) for (const id of [...new Set([r.artistId, ...r.artistIds])]) { const v = artistTotals.get(id) ?? { _count: 0, total: 0 }; v._count++; v.total += r.totalRp; artistTotals.set(id, v); }
  const byA = [...artistTotals].map(([artistId, v]) => ({ artistId, _count: v._count, _sum: { totalRp: v.total } }));
  const nm = (id: string, l: { id: string; name: string }[]) => l.find((x) => x.id === id)?.name ?? id, days = Array.from({ length: Math.min(92, Math.round((+lt - +gte) / 86400000)) }, (_, i) => ({ k: localParts(new Date(+gte + i * 86400000), TZ).date, v: 0 }));
  for (const r of rows) { const d = days.find((x) => x.k === localParts(r.createdAt, TZ).date); if (d) d.v += r.totalRp; } const max = Math.max(1, ...days.map((d) => d.v));
  const T = (title: string, k: string, rs: any[], l?: any[]) => (<><h2 style={{ margin: "20px 0 8px" }}>{title}</h2><Tbl head={[title.replace("Pendapatan per ", ""), "Transaksi", "Pendapatan"]} rows={rs.sort((a, b) => b._sum.totalRp - a._sum.totalRp).map((r) => [l ? nm(r[k], l) : r[k], r._count, rp(r._sum.totalRp ?? 0)])} /></>);
  return (<><h1>Analisis Pendapatan</h1><RangeFilter sp={sp}><BranchSel sp={sp} /></RangeFilter>
    <div className="card"><h2>Pendapatan harian</h2><div className="bars">{days.map((d) => <i key={d.k} title={`${d.k}: ${rp(d.v)}`} style={{ height: Math.max(2, (d.v / max) * 100) + "%" }} />)}</div></div>
    {T("Pendapatan per cabang", "branchId", byB, branches)}{T("Pendapatan per kasir", "cashierId", byC, users)}{T("Pendapatan per barber", "artistId", byA, users)}{T("Pendapatan per layanan", "serviceName", byS)}</>);
}
