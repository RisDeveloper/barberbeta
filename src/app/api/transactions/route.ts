export const dynamic = "force-dynamic";
import { z } from "zod"; import { randomBytes } from "crypto";
import { prisma } from "@/lib/db"; import { requireUser, branchScope, handle, HttpError } from "@/lib/session"; import { commissionFor } from "@/lib/commission";
const Body = z.object({ services: z.array(z.string().min(1)).min(1).optional(), artists: z.array(z.string().min(1)).min(1).optional(),
  serviceId: z.string().optional(), artistId: z.string().optional(), discountRp: z.number().int().min(0).default(0),
  cashReceivedRp: z.number().int().min(0), paymentMethod: z.enum(["Tunai", "QRIS"]).default("Tunai"), customerName: z.string().max(80).optional(), idempotencyKey: z.string().min(8).max(64) })
  .refine((b) => (b.services?.length ?? (b.serviceId ? 1 : 0)) > 0, { message: "Pilih minimal satu layanan" })
  .refine((b) => (b.artists?.length ?? (b.artistId ? 1 : 0)) > 0, { message: "Pilih minimal satu barber" });

export const POST = (req: Request) => handle(async () => {
  const user = await requireUser(["CASHIER"]); const branchId = branchScope(user)!;
  const b = Body.parse(await req.json());
  const serviceIds = [...new Set(b.services?.length ? b.services : b.serviceId ? [b.serviceId] : [])];
  const artistIds = [...new Set(b.artists?.length ? b.artists : b.artistId ? [b.artistId] : [])];
  const tx = await prisma.$transaction(async (db) => {
    const dup = await db.transaction.findUnique({ where: { idempotencyKey: b.idempotencyKey } });
    if (dup) { if (dup.cashierId !== user.id) throw new HttpError(409, "Transaksi duplikat"); return dup; }
    const foundServices = await db.service.findMany({ where: { id: { in: serviceIds }, active: true, deletedAt: null, OR: [{ branchId: null, branchIds: { isEmpty: true } }, { branchId }, { branchIds: { has: branchId } }] } });
    const services = serviceIds.map((id) => foundServices.find((s) => s.id === id)).filter((s): s is (typeof foundServices)[number] => !!s);
    if (services.length !== serviceIds.length) throw new HttpError(404, "Layanan tidak ditemukan");
    const foundArtists = await db.user.findMany({ where: { id: { in: artistIds }, role: "EMPLOYEE", branchId, active: true, deletedAt: null } });
    const artists = artistIds.map((id) => foundArtists.find((a) => a.id === id)).filter((a): a is (typeof foundArtists)[number] => !!a);
    if (artists.length !== artistIds.length) throw new HttpError(404, "Barber tidak ditemukan di cabang ini");
    const subtotal = services.reduce((n, s) => n + s.priceRp, 0);
    if (b.discountRp > subtotal) throw new HttpError(400, "Diskon melebihi total harga");
    const totalRp = subtotal - b.discountRp;
    if (b.cashReceivedRp < totalRp) throw new HttpError(400, "Tunai diterima kurang dari total");
    const now = new Date();
    const customer = b.customerName ? await db.user.findFirst({ where: { name: b.customerName, role: "MEMBER", deletedAt: null } }) : null;
    const created = await db.transaction.create({ data: { publicId: `TRX-${now.toISOString().slice(0, 10).replace(/-/g, "")}-${randomBytes(3).toString("hex").toUpperCase()}`,
      idempotencyKey: b.idempotencyKey, branchId, cashierId: user.id, artistId: artists[0].id, serviceId: services[0].id,
      serviceIds, artistIds, serviceName: services.map((s) => s.name).join(" + "), barberNames: artists.map((a) => a.name).join(" + "),
      priceRp: subtotal, discountRp: b.discountRp, totalRp, cashReceivedRp: b.cashReceivedRp, changeRp: b.cashReceivedRp - totalRp, paymentMethod: b.paymentMethod,
      customerName: b.customerName, customerId: customer?.id, status: "COMPLETED" } });
    const points = services.reduce((n, s) => n + (s.loyaltyPoints ?? 0), 0);
    if (customer && points > 0) await db.user.update({ where: { id: customer.id }, data: { loyaltyPoints: { increment: points } } });
    const amounts = new Map<string, number>();
    for (const s of services) for (const a of artists) {
      const override = await db.serviceCommission.findUnique({ where: { serviceId_userId: { serviceId: s.id, userId: a.id } } });
      const fixed = override?.commissionRp ?? s.commissionRp;
      if (fixed > 0) amounts.set(a.id, (amounts.get(a.id) ?? 0) + Math.floor(fixed / artists.length));
      else { const c = await commissionFor(db, a.id, "EMPLOYEE", branchId, Math.floor(s.priceRp / artists.length), now); if (c) amounts.set(a.id, (amounts.get(a.id) ?? 0) + c.amountRp); }
    }
    for (const [userId, amountRp] of amounts) if (amountRp > 0) await db.commission.create({ data: { transactionId: created.id, userId, ruleId: null, amountRp } });
    const cc = await commissionFor(db, user.id, "CASHIER", branchId, totalRp, now);
    if (cc) await db.commission.create({ data: { transactionId: created.id, userId: user.id, ruleId: cc.ruleId, amountRp: cc.amountRp } });
    await db.auditLog.create({ data: { actorId: user.id, action: "TX_CREATE", entity: "Transaction", entityId: created.id } });
    return created;
  });
  return Response.json({ id: tx.publicId, totalRp: tx.totalRp, cashReceivedRp: tx.cashReceivedRp, changeRp: tx.changeRp, serviceName: tx.serviceName, barberNames: tx.barberNames ?? "" }, { status: 201 });
});
