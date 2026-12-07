import { guard } from "@/lib/guard"; import { prisma } from "@/lib/db"; import { startOfLocalDay, startOfLocalWeek, startOfLocalMonth, dayStart, validDate, rp } from "@/lib/time"; import { countTransactionUnits } from "@/lib/tx-units";
import type { SP } from "@/lib/range";
const P = [["day", "Harian"], ["week", "Mingguan"], ["month", "Bulanan"], ["date", "Per Hari"]] as const;
const OPEX = ["Sewa", "Listrik", "Air", "Peralatan", "Perawatan", "Perlengkapan", "Pemasaran", "Operasional lain"] as const;
export default async function Dashboard({ searchParams: sp }: { searchParams: SP }) {
  const u = await guard("CASHIER"); const b = await prisma.branch.findUniqueOrThrow({ where: { id: u.branchId } });
  const p = P.find(([k]) => k === sp.p)?.[0] ?? "day", today = startOfLocalDay(b.timezone);
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: b.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(today);
  const dstr = validDate(sp.d) ?? todayStr, dateStart = dayStart(dstr, b.timezone);
  const fmt = (d: Date) => new Intl.DateTimeFormat("id-ID", { timeZone: b.timezone, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const gte = p === "week" ? startOfLocalWeek(b.timezone) : p === "month" ? startOfLocalMonth(b.timezone) : p === "date" ? dateStart : today;
  const lt = p === "date" ? new Date(+gte + 86400000) : undefined;
  const where = { branchId: u.branchId, cashierId: u.id, status: "COMPLETED" as const, createdAt: lt ? { gte, lt } : { gte } };
  const rec = { branchId: u.branchId, voidedAt: null, date: { gte, lt: lt ?? new Date(+today + 86400000) } };
  const [a, ca, qa, ox, kb, units] = await Promise.all([prisma.transaction.aggregate({ where, _sum: { totalRp: true } }),
    prisma.transaction.aggregate({ where: { ...where, paymentMethod: "Tunai" }, _sum: { totalRp: true } }),
    prisma.transaction.aggregate({ where: { ...where, paymentMethod: "QRIS" }, _sum: { totalRp: true } }),
    prisma.expenseRecord.aggregate({ where: { ...rec, category: { in: [...OPEX] } }, _sum: { amountRp: true } }),
    prisma.expenseRecord.aggregate({ where: { ...rec, category: "Kasbon" }, _sum: { amountRp: true } }), countTransactionUnits(where)]);
  const revenue = a._sum.totalRp ?? 0, cash = ca._sum.totalRp ?? 0, qris = qa._sum.totalRp ?? 0, opex = ox._sum.amountRp ?? 0, kasbon = kb._sum.amountRp ?? 0;
  const label = p === "date" ? `hari ${new Intl.DateTimeFormat("id-ID", { timeZone: b.timezone, weekday: "long" }).format(gte).toLowerCase()}, ${fmt(gte)}` : P.find(([k]) => k === p)![1].toLowerCase();
  return (<><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 16 }}>
    <h1 style={{ margin: 0 }}>Dasbor</h1><span style={{ fontSize: 13, color: "var(--muted, #5F6368)" }}>{b.name}</span>
  </div>
    <form style={{ marginBottom: 16 }}>
      <div style={{ display: "inline-flex", flexDirection: "column", maxWidth: "100%" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {P.map(([k, l]) => <button key={k} name="p" value={k} className={"btn s" + (p === k ? "" : " t")}>{l}</button>)}
        </div>
        {p === "date" && <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
          <label htmlFor="d" style={{ fontSize: 13 }}>Tanggal</label>
          <input id="d" name="d" type="date" className="field" style={{ margin: 0, height: 40, width: 170, flex: "0 1 170px", minWidth: 110 }} defaultValue={dstr} />
          <button name="p" value="date" className="btn s" style={{ height: 40, flex: "1 0 auto" }}>Terapkan</button>
        </div>}
      </div>
    </form>
    <div className="grid stats four">
    <div className="card stat"><small>Pendapatan {label}</small><b>{rp(revenue)}</b></div>
    <div className="card stat"><small>Pengeluaran operasional {label}</small><b>{rp(opex)}</b></div>
    <div className="card stat"><small>Kasbon {label}</small><b>{rp(kasbon)}</b></div>
    <div className="card stat"><small>Pendapatan bersih {label}</small><b>{rp(revenue - opex)}</b></div>
    <div className="card stat"><small>Pendapatan tunai {label}</small><b>{rp(cash - kasbon)}</b></div>
    <div className="card stat"><small>Pendapatan QRIS {label}</small><b>{rp(qris)}</b></div>
    <div className="card stat"><small>Transaksi {label}</small><b>{units}</b></div></div></>);
}
