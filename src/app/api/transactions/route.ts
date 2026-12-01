export const dynamic = "force-dynamic";
import { z } from "zod"; import { randomBytes } from "crypto";
import { prisma } from "@/lib/db"; import { requireUser, branchScope, handle, HttpError } from "@/lib/session"; import { commissionFor } from "@/lib/commission";
const Item = z.object({ serviceId: z.string().min(1), qty: z.number().int().min(1).max(50), artistIds: z.array(z.string().min(1)).min(1) });
const Body = z.object({ items: z.array(Item).min(1).optional(),
  services: z.array(z.string().min(1)).min(1).optional(), artists: z.array(z.string().min(1)).min(1).optional(),
  serviceId: z.string().optional(), artistId: z.string().optional(), discountRp: z.number().int().min(0).default(0),
  cashReceivedRp: z.number().int().min(0), paymentMethod: z.enum(["Tunai", "QRIS"]).default("Tunai"), customerName: z.string().max(80).optional(), idempotencyKey: z.string().min(8).max(64) });

export const POST = (req: Request) => handle(async () => {
  const user = await requireUser(["CASHIER"]); const branchId = branchScope(user)!;
  const b = Body.parse(await req.json());
  const raw = b.items?.length ? b.items : b.services?.length
    ? b.services.map((serviceId) => ({ serviceId, qty: 1, artistIds: b.artists?.length ? b.artists : b.artistId ? [b.artistId] : [] }))
    : b.serviceId ? [{ serviceId: b.serviceId, qty: 1, artistIds: b.artistId ? [b.artistId] : [] }] : [];
  if (!raw.length || raw.some((x) => !x.artistIds.length)) throw new HttpError(400, "Setiap layanan harus punya barber");
  const merged = new Map<string, { serviceId: string; qty: number; artistIds: string[] }>();
  for (const x of raw) { const cur = merged.get(x.serviceId) ?? { serviceId: x.serviceId, qty: 0, artistIds: [] }; cur.qty += x.qty; cur.artistIds = [...new Set([...cur.artistIds, ...x.artistIds])]; merged.set(x.serviceId, cur); }
  const items = [...merged.values()];
  const serviceIds = items.map((x) => x.serviceId), artistIds = [...new Set(items.flatMap((x) => x.artistIds))];
  const tx = await prisma.$transaction(async (db) => {
    const dup = await db.transaction.findUnique({ where: { idempotencyKey: b.idempotencyKey } });
    if (dup) { if (dup.cashierId !== user.id) throw new HttpError(409, "Transaksi duplikat"); return dup; }
    const foundServices = await db.service.findMany({ where: { id: { in: serviceIds }, active: true, deletedAt: null, OR: [{ branchId: null, branchIds: { isEmpty: true } }, { branchId }, { branchIds: { has: branchId } }] } });
    const serviceMap = new Map(foundServices.map((s) => [s.id, s]));
    if (serviceIds.some((id) => !serviceMap.has(id))) throw new HttpError(404, "Layanan tidak ditemukan");
    const foundArtists = await db.user.findMany({ where: { id: { in: artistIds }, role: "EMPLOYEE", branchId, active: true, deletedAt: null } });
    const artistMap = new Map(foundArtists.map((a) => [a.id, a]));
    if (artistIds.some((id) => !artistMap.has(id))) throw new HttpError(404, "Barber tidak ditemukan di cabang ini");
    const subtotal = items.reduce((n, x) => n + serviceMap.get(x.serviceId)!.priceRp * x.qty, 0);
    if (b.discountRp > subtotal) throw new HttpError(400, "Diskon melebihi total harga");
    const totalRp = subtotal - b.discountRp;
    if (b.cashReceivedRp < totalRp) throw new HttpError(400, "Tunai diterima kurang dari total");
    const now = new Date();
    const customer = b.customerName ? await db.user.findFirst({ where: { name: b.customerName, role: "MEMBER", deletedAt: null } }) : null;
    const created = await db.transaction.create({ data: { publicId: `TRX-${now.toISOString().slice(0, 10).replace(/-/g, "")}-${randomBytes(3).toString("hex").toUpperCase()}`,
      idempotencyKey: b.idempotencyKey, branchId, cashierId: user.id, artistId: artistIds[0], serviceId: serviceIds[0],
      serviceIds, artistIds, assignments: items.map((x) => ({ serviceId: x.serviceId, qty: x.qty, artistIds: x.artistIds })),
      serviceName: items.map((x) => { const s = serviceMap.get(x.serviceId)!; return x.qty > 1 ? `${s.name} x${x.qty}` : s.name; }).join(" + "),
      barberNames: artistIds.map((id) => artistMap.get(id)!.name).join(" + "),
      priceRp: subtotal, discountRp: b.discountRp, totalRp, cashReceivedRp: b.cashReceivedRp, changeRp: b.cashReceivedRp - totalRp, paymentMethod: b.paymentMethod,
      customerName: b.customerName, customerId: customer?.id, status: "COMPLETED" } });
    const points = items.reduce((n, x) => n + (serviceMap.get(x.serviceId)!.loyaltyPoints ?? 0) * x.qty, 0);
    if (customer && points > 0) await db.user.update({ where: { id: customer.id }, data: { loyaltyPoints: { increment: points } } });
    const amounts = new Map<string, number>();
    for (const x of items) {
      const s = serviceMap.get(x.serviceId)!, assigned = x.artistIds.map((id) => artistMap.get(id)!);
      for (let unit = 0; unit < x.qty; unit++) {
        const a = assigned[unit % assigned.length];
        const override = await db.serviceCommission.findUnique({ where: { serviceId_userId: { serviceId: s.id, userId: a.id } } });
        const fixed = override?.commissionRp ?? s.commissionRp;
        if (fixed > 0) amounts.set(a.id, (amounts.get(a.id) ?? 0) + fixed);
        else { const c = await commissionFor(db, a.id, "EMPLOYEE", branchId, s.priceRp, now); if (c) amounts.set(a.id, (amounts.get(a.id) ?? 0) + c.amountRp); }
      }
    }
    for (const [userId, amountRp] of amounts) if (amountRp > 0) await db.commission.create({ data: { transactionId: created.id, userId, ruleId: null, amountRp } });
    const cc = await commissionFor(db, user.id, "CASHIER", branchId, totalRp, now);
    if (cc) await db.commission.create({ data: { transactionId: created.id, userId: user.id, ruleId: cc.ruleId, amountRp: cc.amountRp } });
    await db.auditLog.create({ data: { actorId: user.id, action: "TX_CREATE", entity: "Transaction", entityId: created.id } });
    return created;
  });
  return Response.json({ id: tx.publicId, totalRp: tx.totalRp, cashReceivedRp: tx.cashReceivedRp, changeRp: tx.changeRp, serviceName: tx.serviceName, barberNames: tx.barberNames ?? "" }, { status: 201 });
});
