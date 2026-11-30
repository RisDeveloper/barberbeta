import { startOfLocalDay, startOfLocalWeek, startOfLocalMonth, dayStart, validDate } from "./time";
export type SP = Record<string, string | undefined>;
const D = 86400000;
export const dateFromSlash = (v?: string, hint?: string) => {
  if (!v) return undefined;
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return validDate(s);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return undefined;
  const h = hint?.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const monthFirst = +m[2] > 12 || (h ? +h[2] > 12 : false);
  const mo = monthFirst ? +m[1] : +m[2], da = monthFirst ? +m[2] : +m[1];
  return validDate(`${m[3]}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`);
};
/** Presets are resolved in the branch timezone. `lt` is exclusive. */
export function resolveRange(sp: SP, tz: string, def = "month") {
  const from = dateFromSlash(sp.from, sp.to), to = dateFromSlash(sp.to, sp.from);
  const key = (from || to) ? "custom" : (sp.range ?? def), d0 = startOfLocalDay(tz); let gte: Date, lt: Date;
  if (key === "today") { gte = d0; lt = new Date(+d0 + D); }
  else if (key === "yesterday") { gte = new Date(+d0 - D); lt = d0; }
  else if (key === "week") { gte = startOfLocalWeek(tz); lt = new Date(+d0 + D); }
  else if (key === "custom" && from) { gte = dayStart(from, tz); lt = new Date((to ? +dayStart(to, tz) : +gte) + D); }
  else { gte = startOfLocalMonth(tz); lt = new Date(+d0 + D); }
  return { key, gte, lt };
}
export const qs = (sp: SP, over: SP = {}) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries({ ...sp, ...over })) if (v) p.set(k, v); const s = p.toString(); return s ? "?" + s : ""; };
export const csvEsc = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
