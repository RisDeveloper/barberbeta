export type BackupScope = "transactions" | "incomes" | "expenses" | "attendance";

export const BACKUP_SCOPES: { id: BackupScope; label: string; desc: string }[] = [
  { id: "transactions", label: "Transaksi POS + komisi", desc: "Semua transaksi penjualan beserta komisi barber dan kasir." },
  { id: "incomes", label: "Pendapatan tambahan", desc: "Pendapatan manual di menu Pendapatan & Pengeluaran." },
  { id: "expenses", label: "Pengeluaran (termasuk Kasbon)", desc: "Kasbon, gaji, insentif, bonus, sewa, operasional, dan lainnya." },
  { id: "attendance", label: "Absensi", desc: "Riwayat check-in dan check-out karyawan." },
];

const LABELS: Record<string, string> = {
  transactions: "Transaksi",
  commissions: "Komisi",
  incomes: "Pendapatan",
  expenses: "Pengeluaran",
  attendance: "Absensi",
};

export const scopeLabel = (id: string) => LABELS[id] ?? id;

export function countsText(counts: unknown): string {
  const c = (counts && typeof counts === "object" ? counts : {}) as Record<string, unknown>;
  const parts = ["transactions", "commissions", "incomes", "expenses", "attendance"]
    .map((k) => [Number(c[k] ?? 0), LABELS[k]] as const)
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${n} ${label}`);
  return parts.length ? parts.join(" · ") : "Tidak ada data";
}
