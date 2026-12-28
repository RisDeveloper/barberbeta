import { prisma } from "@/lib/db"; import { ownerCtx, TZ } from "@/lib/owner"; import { resolveRange, type SP } from "@/lib/range"; import RangeFilter from "@/components/RangeFilter"; import BranchSel from "@/components/BranchSel"; import { F } from "@/components/F"; import Tbl from "@/components/Tbl"; import { hm, todayLocal } from "@/lib/time"; import { st } from "@/lib/labels"; import { repairAttendance, repairOneAttendance } from "../actions";
export default async function Attendance({ searchParams: sp }: { searchParams: SP }) {
  await ownerCtx(); const R = resolveRange(sp, TZ, "today"), today = todayLocal(TZ), role = ["EMPLOYEE", "CASHIER", "ADMIN"].find((r) => r === sp.role);
  const where: any = { checkInAt: { gte: R.gte, lt: R.lt }, ...(sp.branch && { branchId: sp.branch }), user: { ...(role && { role }), ...(sp.q && { name: { contains: sp.q, mode: "insensitive" } }) } };
  if (sp.status === "INCOMPLETE") { where.checkOutAt = null; where.workDate = { lt: today }; } else if (["PRESENT", "LATE", "ON_LEAVE", "ABSENT"].includes(sp.status ?? "")) where.status = sp.status;
  const [rows, emps] = await Promise.all([
    prisma.attendanceRecord.findMany({ where, orderBy: { checkInAt: "desc" }, take: 300, include: { user: { select: { name: true, role: true } }, branch: { select: { name: true } } } }),
    prisma.user.findMany({ where: { deletedAt: null, role: { in: ["EMPLOYEE", "CASHIER", "ADMIN"] }, ...(sp.branch && { branchId: sp.branch }) }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } }),
  ]);
  return (<><h1>Absensi Karyawan</h1>
    <form action={repairAttendance} className="fr" style={{ marginBottom: 12 }}>
      <F l="Perbaiki dari tanggal" n="from" t="date" ph="YYYY-MM-DD" />
      <F l="Sampai tanggal" n="to" t="date" ph="YYYY-MM-DD" />
      <BranchSel sp={sp} />
      <F l="Karyawan (opsional)" n="userId" o={[["", "Semua karyawan"], ...emps.map((e) => [e.id, `${e.name} (${e.email})`] as [string, string])]} />
      <button className="btn s">Perbaiki status LATE</button>
    </form>
    <div className="portal" style={{ margin: "0 0 12px" }}>Kosongkan tanggal untuk memeriksa semua record LATE. Status dihitung ulang dari jam masuk yang tersimpan menggunakan jadwal + toleransi karyawan (default 30 menit kalau kosong); yang memang masih terlambat tidak diubah. Atau klik “Cek ulang” pada baris tertentu.</div>
    <RangeFilter sp={sp} def="today"><BranchSel sp={sp} /><F l="Karyawan" n="q" d={sp.q} /><F l="Peran" n="role" d={sp.role} o={[["", "Semua"], ["EMPLOYEE", "Barber"], ["CASHIER", "Kasir"], ["ADMIN", "Admin"]]} />
    <F l="Status" n="status" d={sp.status} o={[["", "Semua"], ...["PRESENT", "LATE", "ON_LEAVE", "ABSENT", "INCOMPLETE"].map((s) => [s, st(s)] as [string, string])]} /></RangeFilter>
    <Tbl head={["Cabang", "Karyawan", "Tanggal", "Masuk", "Keluar", "Status", "Jam", ""]} rows={rows.map((r) => { const inc = !r.checkOutAt && r.workDate < today;
      return [r.branch.name, r.user.name, r.workDate, hm(r.checkInAt, TZ), hm(r.checkOutAt, TZ), <span className={"pill " + (inc ? "bad" : r.status === "LATE" ? "late" : "ok")}>{st(inc ? "INCOMPLETE" : r.status)}</span>, r.checkOutAt ? ((+r.checkOutAt - +r.checkInAt) / 3600000).toFixed(1) : "—", r.status === "LATE" ? <form action={repairOneAttendance}><input type="hidden" name="id" value={r.id} /><button className="btn s t" type="submit">Cek ulang</button></form> : ""]; })} empty="Belum ada data absensi." /></>);
}
