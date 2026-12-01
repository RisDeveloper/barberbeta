export const dynamic = "force-dynamic";
import { prisma } from "@/lib/db";
import { handle, HttpError, requireUser } from "@/lib/session";

export const GET = (_req: Request, { params }: { params: { id: string } }) => handle(async () => {
  await requireUser(["OWNER"]);
  const b = await prisma.dataBackup.findUnique({ where: { id: params.id } });
  if (!b) throw new HttpError(404, "Backup tidak ditemukan");
  const body = JSON.stringify({
    id: b.id, name: b.name, note: b.note, scopes: b.scopes, counts: b.counts,
    branchId: b.branchId, branchName: b.branchName, createdAt: b.createdAt, payload: b.payload,
  }, null, 2);
  const safe = b.name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "backup";
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safe}.json"`,
    },
  });
});
