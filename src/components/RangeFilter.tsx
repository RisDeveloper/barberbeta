"use client";
import { useEffect, useRef, type ReactNode } from "react";
import type { SP } from "@/lib/range";
const P = [["today", "Hari ini"], ["yesterday", "Kemarin"], ["week", "Minggu ini"], ["month", "Bulan ini"], ["custom", "Rentang khusus"]];
export default function RangeFilter({ sp, def = "month", children }: { sp: SP; def?: string; children?: ReactNode }) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = ref.current; if (!form) return;
    const range = form.elements.namedItem("range") as HTMLSelectElement | null;
    const from = form.elements.namedItem("from") as HTMLInputElement | null;
    const to = form.elements.namedItem("to") as HTMLInputElement | null;
    if (!range || !from || !to) return;
    const onRange = () => { if (range.value !== "custom") { from.value = ""; to.value = ""; } };
    const onDate = () => { if (from.value || to.value) range.value = "custom"; };
    range.addEventListener("change", onRange);
    from.addEventListener("change", onDate);
    to.addEventListener("change", onDate);
    if (range.value !== "custom") onRange();
    return () => { range.removeEventListener("change", onRange); from.removeEventListener("change", onDate); to.removeEventListener("change", onDate); };
  }, []);
  return (<form ref={ref} className="range" style={{ display: "flex", gap: 8, alignItems: "end", marginBottom: 16 }}>
    <div><label htmlFor="range">Periode</label><select id="range" name="range" className="field" style={{ margin: 0 }} defaultValue={sp.range ?? def}>{P.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
    <div className="rangeDate"><label htmlFor="from">Dari</label><input id="from" name="from" type="date" className="field" style={{ margin: 0 }} defaultValue={sp.from} /></div>
    <div className="rangeDate"><label htmlFor="to">Sampai</label><input id="to" name="to" type="date" className="field" style={{ margin: 0 }} defaultValue={sp.to} /></div>
    {children}<button className="btn" style={{ width: 110 }}>Terapkan</button></form>);
}
