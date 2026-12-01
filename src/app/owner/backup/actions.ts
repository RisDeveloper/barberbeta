"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { HttpError, requireUser } from "@/lib/session";
import { TZ } from "@/lib/owner";
import { BACKUP_SCOPES, type BackupScope } from "@/lib/backup";
import { createBackup, restoreBackupData } from "@/lib/backup-ops";

const toast = (type: "ok" | "err", msg: string) => {
  try { cookies().set("toast", `${type}:${msg}`, { path: "/", maxAge: 10 }); } catch {}
};
const done = () => revalidatePath("/owner", "layout");
const me = () => requireUser(["OWNER"]);
const defaultName = () => `Backup ${new Date().toLocaleString("id-ID", { timeZone: TZ })}`;

function scopesOf(fd: FormData): BackupScope[] {
  const valid = new Set(BACKUP_SCOPES.map((s) => s.id));
  return Array.from(new Set(fd.getAll("scope").map(String).filter((v): v is BackupScope => valid.has(v as BackupScope))));
}

async function branchOf(fd: FormData) {
  const branchId = String(fd.get("branchId") ?? "").trim() || undefined;
  if (!branchId) return { branchId: undefined, branchName: null };
  const branch = await prisma.branch.findFirst({ where: { id: branchId, deletedAt: null }, select: { name: true } });
  if (!branch) throw new HttpError(400, "Cabang tidak ditemukan");
  return { branchId, branchName: branch.name };
}

async function save(fd: FormData, reset: boolean) {
  const o = await me();
  try {
    const scopes = scopesOf(fd);
    if (!scopes.length) throw new HttpError(400, "Pilih minimal satu jenis data");
    const { branchId, branchName } = await branchOf(fd);
    const name = (String(fd.get("name") ?? "").trim() || defaultName()).slice(0, 120);
    const note = String(fd.get("note") ?? "").trim().slice(0, 240) || null;

    const backup = await createBackup({ scopes, branchId, branchName, name, note, createdById: o.id, reset });
    toast("ok", reset ? `Reset selesai. Backup "${backup.name}" tersimpan.` : `Backup "${backup.name}" tersimpan.`);
  } catch (e) {
    toast("err", e instanceof HttpError ? e.message : reset ? "Gagal reset data" : "Gagal membuat backup");
  }
  done();
}

export async function resetData(fd: FormData) {
  await save(fd, true);
}

export async function backupNow(fd: FormData) {
  await save(fd, false);
}

export async function restoreBackup(fd: FormData) {
  const o = await me();
  try {
    const id = String(fd.get("id") ?? "");
    const b = await restoreBackupData(id, o.id);
    if (!b) throw new HttpError(404, "Backup tidak ditemukan");
    toast("ok", `Backup "${b.name}" berhasil direstore.`);
  } catch (e) {
    toast("err", e instanceof HttpError ? e.message : "Gagal restore backup");
  }
  done();
}
