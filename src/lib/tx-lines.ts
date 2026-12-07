import { Prisma } from "@prisma/client"; import { prisma } from "./db";
export type TxLineSource = { id: string; assignments: Prisma.JsonValue | null; serviceIds: string[]; artistIds: string[]; serviceName: string; barberNames?: string | null; artist?: { name: string } | null };
export type TxLine = { key: string; service: string; barber: string };
const items = (a: Prisma.JsonValue | null) => { const out: Record<string, unknown>[] = []; if (Array.isArray(a)) for (const x of a) if (x && typeof x === "object" && !Array.isArray(x)) out.push(x as unknown as Record<string, unknown>); return out; };
const strings = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : []);
export function txLineIds(rows: TxLineSource[]) {
  const serviceIds = new Set<string>(), artistIds = new Set<string>();
  for (const r of rows) {
    r.serviceIds.forEach((id) => serviceIds.add(id));
    r.artistIds.forEach((id) => artistIds.add(id));
    for (const it of items(r.assignments)) {
      if (typeof it.serviceId === "string") serviceIds.add(it.serviceId);
      strings(it.artistIds).forEach((id) => artistIds.add(id));
    }
  }
  return { serviceIds: [...serviceIds], artistIds: [...artistIds] };
}
export async function lineNameMaps(rows: TxLineSource[]) {
  const ids = txLineIds(rows);
  const [services, artists] = await Promise.all([
    ids.serviceIds.length ? prisma.service.findMany({ where: { id: { in: ids.serviceIds } }, select: { id: true, name: true } }) : [],
    ids.artistIds.length ? prisma.user.findMany({ where: { id: { in: ids.artistIds } }, select: { id: true, name: true } }) : [],
  ]);
  return { serviceNames: new Map(services.map((s) => [s.id, s.name])), artistNames: new Map(artists.map((a) => [a.id, a.name])) };
}
export function txLines(tx: TxLineSource, serviceNames: Map<string, string>, artistNames: Map<string, string>): TxLine[] {
  const fallbackBarber = tx.barberNames || tx.artist?.name || "—", splitBarbers = (tx.barberNames ?? "").split(" + ").filter(Boolean), out: TxLine[] = [];
  for (const it of items(tx.assignments)) {
    const service = (typeof it.serviceId === "string" && serviceNames.get(it.serviceId)) || tx.serviceName;
    const ids = strings(it.artistIds), qty = typeof it.qty === "number" && Number.isFinite(it.qty) && it.qty > 0 ? Math.floor(it.qty) : 1;
    for (let unit = 0; unit < qty; unit++) out.push({ key: `${tx.id}-${out.length}`, service, barber: ids.length ? artistNames.get(ids[unit % ids.length]) ?? fallbackBarber : fallbackBarber });
  }
  if (out.length) return out;
  if (tx.serviceIds.length > 1) return tx.serviceIds.map((id, i) => ({ key: `${tx.id}-${i}`, service: serviceNames.get(id) ?? tx.serviceName, barber: splitBarbers[i] ?? fallbackBarber }));
  return [{ key: tx.id, service: tx.serviceName, barber: fallbackBarber }];
}
