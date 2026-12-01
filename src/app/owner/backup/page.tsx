import { prisma } from "@/lib/db";
import { ownerCtx, TZ } from "@/lib/owner";
import { dt } from "@/lib/time";
import { BACKUP_SCOPES, countsText, scopeLabel } from "@/lib/backup";
import Tbl from "@/components/Tbl";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import { backupNow, resetData, restoreBackup } from "./actions";

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  await ownerCtx();
  const [branches, backups] = await Promise.all([
    prisma.branch.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.dataBackup.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  ]);

  return (<>
    <h1>Reset &amp; Backup Data</h1>
    <div className="card" style={{ marginBottom: 16 }}>
      <h2>Reset data</h2>
      <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--muted, #5F6368)" }}>
        Backup otomatis dibuat sebelum reset, jadi data masih bisa direstore kapan saja. Data master (cabang, karyawan, layanan) tidak ikut dihapus.
      </p>
      <form action={resetData} className="fr">
        <label style={{ flex: "1 1 240px" }}>Nama backup (opsional)
          <input name="name" className="field" style={{ margin: 0 }} placeholder="Contoh: Tutup buku November" />
        </label>
        <label style={{ flex: "1 1 220px" }}>Cabang
          <select name="branchId" className="field" style={{ margin: 0 }}>
            <option value="">Semua cabang</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label style={{ flex: "1 1 100%" }}>Catatan (opsional)
          <input name="note" className="field" style={{ margin: 0 }} placeholder="Misal: reset setelah laporan November" />
        </label>
        <div style={{ flex: "1 1 100%" }}>
          <div style={{ fontSize: 12, color: "var(--muted, #5F6368)", margin: "4px 0 8px" }}>Data yang diikutkan:</div>
          <div style={{ display: "grid", gap: 8 }}>
            {BACKUP_SCOPES.map((s) => (
              <label key={s.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13 }}>
                <input type="checkbox" name="scope" value={s.id} defaultChecked style={{ marginTop: 3 }} />
                <span><b>{s.label}</b><br /><span style={{ fontSize: 12, color: "var(--muted, #5F6368)" }}>{s.desc}</span></span>
              </label>
            ))}
          </div>
        </div>
        <div style={{ flex: "1 1 100%", background: "#FCE8E6", color: "#B3261E", borderRadius: 12, padding: "10px 12px", fontSize: 13 }}>
          Reset menghapus data terpilih dari laporan. Backup dibuat otomatis dan bisa direstore kapan saja. Data master tidak dihapus.
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <ConfirmSubmit className="btn danger" message="Reset data terpilih? Backup otomatis akan dibuat dulu.">Backup &amp; Reset</ConfirmSubmit>
          <button className="btn t" formAction={backupNow}>Backup saja</button>
        </div>
      </form>
    </div>

    <h2>Riwayat backup</h2>
    <Tbl head={["Waktu", "Nama", "Cabang", "Isi", "Status", "Aksi"]} rows={backups.map((b) => {
      const scopes = (b.scopes as string[]).map(scopeLabel).join(", ") || "—";
      return [
        dt(b.createdAt, TZ),
        <div><b>{b.name}</b>{b.note ? <div style={{ fontSize: 12, color: "var(--muted, #5F6368)" }}>{b.note}</div> : null}</div>,
        b.branchName ?? "Semua cabang",
        <div>{scopes}<div style={{ fontSize: 12, color: "var(--muted, #5F6368)" }}>{countsText(b.counts)}</div></div>,
        <span className={"pill " + (b.restoreCount ? "ok" : "mute")}>{b.restoreCount ? `Direstore ${b.restoreCount}×` : "Belum direstore"}</span>,
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <form action={restoreBackup}>
            <input type="hidden" name="id" value={b.id} />
            <ConfirmSubmit className="btn s" message={`Restore backup "${b.name}"? Data yang belum ada akan ditambahkan.`}>Restore</ConfirmSubmit>
          </form>
          <a className="btn s t" href={`/api/owner/backups/${b.id}`}>Unduh JSON</a>
        </div>,
      ];
    })} empty="Belum ada backup." />
  </>);
}
