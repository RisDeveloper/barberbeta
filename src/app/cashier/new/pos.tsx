"use client";
import { useEffect, useRef, useState } from "react";
import { buildQris } from "@/lib/qris";
import { buildReceipt } from "@/lib/escpos";
import { bluetoothSupported, connectPrinter, printBytes } from "@/lib/bluetooth-printer";
import { clearPrinterLog, subscribePrinterLog, type PrinterLogEntry } from "@/lib/printer-log";
const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
type S = { id: string; name: string; priceRp: number; commissionRp?: number; loyaltyPoints?: number }; type A = { id: string; name: string; available: boolean };
type Line = { key: string; serviceId: string; qty: number; artistIds: string[] };
export default function POS() {
  const [services, setS] = useState<S[]>([]), [artists, setA] = useState<A[]>([]);
  const [lines, setLines] = useState<Line[]>([]), [q, setQ] = useState(""), [onlyAvail, setOnly] = useState(false);
  const [disc, setDisc] = useState(0), [cash, setCash] = useState(0), [cust, setCust] = useState("");
  const [pay, setPay] = useState<"cash" | "qris">("cash");
  const cashRef = useRef<HTMLInputElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrisStatic, setQrisStatic] = useState(process.env.NEXT_PUBLIC_QRIS_STATIC ?? "");
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState<{ id: string; totalRp: number; changeRp: number; cashReceivedRp?: number; serviceName?: string; barberNames?: string } | null>(null);
  const [branchName, setBranchName] = useState("");
  const [branchAddress, setBranchAddress] = useState("");
  const [branchBranding, setBranchBranding] = useState("Powered by The System Pos");
  const [branchLogoUrl, setBranchLogoUrl] = useState("");
  const [receiptWidthMm, setReceiptWidthMm] = useState(58);
  const [printMode, setPrintMode] = useState<"system" | "pdf" | "ble">("system");
  const [printLog, setPrintLog] = useState<PrinterLogEntry[]>([]);
  const isIOS = typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && (navigator as any).maxTouchPoints > 1));
  const key = useRef<string>();
  const load = () => { fetch("/api/services").then((r) => r.json()).then((d) => { setS(d.services ?? []); setBranchName(d.branchName ?? ""); setBranchLogoUrl(d.branchLogoUrl ?? ""); setBranchAddress(d.branchAddress ?? ""); setBranchBranding(d.branchBranding ?? "Powered by The System Pos"); setReceiptWidthMm(d.receiptWidthMm ?? 58); setQrisStatic(d.qrisStatic ?? process.env.NEXT_PUBLIC_QRIS_STATIC ?? ""); }).catch(() => {}); fetch("/api/artists").then((r) => r.json()).then((d) => setA(d.artists ?? [])).catch(() => {}); };
  useEffect(load, []);
  useEffect(() => {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && (navigator as any).maxTouchPoints > 1);
    const saved = (() => { try { return localStorage.getItem("receiptPrintMode"); } catch { return null; } })();
    setPrintMode(saved === "system" || saved === "pdf" || saved === "ble" ? saved : ios ? "pdf" : bluetoothSupported() ? "ble" : "system");
  }, []);
  useEffect(() => subscribePrinterLog(setPrintLog), []);
  const chooseMode = (m: typeof printMode) => { setPrintMode(m); try { localStorage.setItem("receiptPrintMode", m); } catch {} };
  const lineData = lines.map((l) => ({ ...l, s: services.find((s) => s.id === l.serviceId) })).filter((l): l is Line & { s: S } => !!l.s);
  const subtotal = lineData.reduce((n, l) => n + l.s.priceRp * l.qty, 0);
  const artistNames = new Map(artists.map((a) => [a.id, a.name]));
  const barberText = [...new Set(lineData.flatMap((l) => l.artistIds))].map((id) => artistNames.get(id) ?? "").filter(Boolean).join(" + ");
  const total = Math.max(0, subtotal - disc), change = cash - total;
  const mm = receiptWidthMm >= 76 ? 80 : 58, rfs = mm === 80 ? 12 : 10, rpad = mm === 80 ? 4 : 2;
  const qrisPayload = pay === "qris" && qrisStatic && lineData.length ? buildQris(qrisStatic, total) : "";
  useEffect(() => { if (!qrisPayload) { setQrDataUrl(""); return; } let cancelled = false; (async () => { const { default: QRCode } = await import("qrcode"); const url = await QRCode.toDataURL(qrisPayload, { scale: 5, margin: 4 }); if (!cancelled) setQrDataUrl(url); })(); return () => { cancelled = true; }; }, [qrisPayload]);
  const shown = artists.filter((a) => a.name.toLowerCase().includes(q.toLowerCase()) && (!onlyAvail || a.available));
  useEffect(() => { if (pay === "qris") setCash(total); }, [pay, total]);
  useEffect(() => { if (disc > subtotal) setDisc(subtotal); }, [disc, subtotal]);
  const label = (l: Line & { s: S }) => l.qty > 1 ? `${l.s.name} x${l.qty}` : l.s.name;
  const lineBarbers = (l: Line) => l.artistIds.map((id) => artistNames.get(id) ?? "").filter(Boolean).join(" + ");
  const addService = (s: S) => setLines((ls) => { const found = ls.find((l) => l.serviceId === s.id); return found ? ls.map((l) => l.key === found.key ? { ...l, qty: Math.min(50, l.qty + 1) } : l) : [...ls, { key: crypto.randomUUID(), serviceId: s.id, qty: 1, artistIds: [] }]; });
  const setQty = (k: string, n: number) => setLines((ls) => ls.map((l) => l.key === k ? { ...l, qty: Math.max(1, Math.min(50, n)), artistIds: l.artistIds.slice(0, Math.max(1, Math.min(50, n))) } : l));
  const toggleArtist = (k: string, id: string) => setLines((ls) => ls.map((l) => l.key === k ? { ...l, artistIds: l.artistIds.includes(id) ? l.artistIds.filter((x) => x !== id) : (l.artistIds.length >= l.qty ? l.artistIds : [...l.artistIds, id]) } : l));
  async function confirm() {
    setBusy(true); setErr(""); key.current ??= crypto.randomUUID();
    const r = await fetch("/api/transactions", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: lines.map((l) => ({ serviceId: l.serviceId, qty: l.qty, artistIds: l.artistIds })), discountRp: disc, cashReceivedRp: cash, paymentMethod: pay === "qris" ? "QRIS" : "Tunai", customerName: cust || undefined, idempotencyKey: key.current }) });
    const d = await r.json(); setBusy(false);
    if (!r.ok) { setErr(d.error ?? "Gagal"); (window as any).__showToast?.("err", d.error ?? "Gagal"); return; }
    key.current = undefined; setDone(d); (window as any).__showToast?.("ok", "Transaksi berhasil");
  }
  function reset() { setDone(null); setLines([]); setDisc(0); setCash(0); setCust(""); load(); }
  async function printBluetooth() {
    if (!done) return;
    try {
      clearPrinterLog();
      (window as any).__showToast?.("ok", "Menghubungkan printer…");
      const name = await connectPrinter();
      (window as any).__showToast?.("ok", `Terhubung: ${name}`);
      const bytes = buildReceipt({
        widthMm: mm,
        shop: branchName || "TheSystem", address: branchAddress || undefined, branding: branchBranding, date: new Date(),
        service: lineData.map(label).join(" + "),
        lines: lineData.map((l) => ({ name: label(l), barbers: lineBarbers(l), priceRp: l.s.priceRp * l.qty })),
        barber: barberText, customer: cust || undefined, priceRp: subtotal, discountRp: disc,
        totalRp: done.totalRp, paidRp: done.cashReceivedRp ?? cash, changeRp: done.changeRp,
        method: pay === "qris" ? "QRIS" : "Tunai", footer: "",
      });
      (window as any).__showToast?.("ok", `Mengirim ${bytes.length} byte ke ${name}…`);
      await printBytes(bytes);
      (window as any).__showToast?.("ok", `Struk selesai dikirim ke ${name}`);
    } catch (e: any) { (window as any).__showToast?.("err", e?.message ?? "Gagal mencetak via Bluetooth"); }
  }
  async function sharePdf() {
    if (!done) return;
    try {
      const { jsPDF } = await import("jspdf");
      const rows: { l?: string; r?: string; c?: string; b?: boolean; dash?: boolean; size?: number }[] = [];
      rows.push({ c: "TheSystem", b: true, size: 1 });
      if (branchName) rows.push({ c: branchName });
      if (branchAddress) rows.push({ c: branchAddress, size: -1 });
      rows.push({ c: branchBranding, size: -1 });
      rows.push({ dash: true });
      rows.push({ l: "Tanggal", r: new Date().toLocaleString("id-ID") });
      rows.push({ l: "No", r: done.id });
      rows.push({ dash: true });
      for (const l of lineData) {
        rows.push({ l: label(l), r: rp(l.s.priceRp * l.qty) });
        if (lineBarbers(l)) rows.push({ l: "  " + (lineBarbers(l).length > 22 ? lineBarbers(l).slice(0, 21) + "…" : lineBarbers(l)), r: "", size: -1 });
      }
      rows.push({ l: "Barber", r: barberText.length > 22 ? barberText.slice(0, 21) + "…" : (barberText || "-") });
      if (cust) rows.push({ l: "Pelanggan", r: cust });
      rows.push({ dash: true });
      if (disc > 0) rows.push({ l: "Diskon", r: "-" + rp(disc) });
      rows.push({ l: "Total", r: rp(done.totalRp), b: true });
      rows.push({ l: pay === "qris" ? "QRIS" : "Tunai", r: rp(done.cashReceivedRp ?? cash) });
      rows.push({ l: "Kembalian", r: rp(done.changeRp) });
      rows.push({ dash: true });
      rows.push({ c: "Terima kasih!" });
      const base = mm === 80 ? 9 : 7.5, lh = mm === 80 ? 4.2 : 3.6, pad = rpad;
      const height = pad * 2 + 6 + rows.reduce((a, r) => a + (r.dash ? lh * 0.9 : r.size && r.size > 0 ? lh * 1.2 : lh), 0) + 4;
      const doc = new jsPDF({ unit: "mm", format: [mm, height], compress: true });
      let y = pad + 3;
      for (const r of rows) {
        if (r.dash) { doc.setLineDashPattern([0.7, 0.7], 0); doc.setDrawColor(0); doc.line(pad, y, mm - pad, y); doc.setLineDashPattern([], 0); y += lh * 0.9; continue; }
        if (r.c !== undefined) { doc.setFont("courier", r.b ? "bold" : "normal"); doc.setFontSize(base + (r.size === 1 ? 2 : r.size === -1 ? -2 : 0)); doc.text(r.c, mm / 2, y, { align: "center" }); }
        else { doc.setFont("courier", r.b ? "bold" : "normal"); doc.setFontSize(base + (r.b ? 1 : 0)); doc.text(String(r.l ?? ""), pad, y); doc.text(String(r.r ?? ""), mm - pad, y, { align: "right" }); }
        y += r.size && r.size > 0 ? lh * 1.2 : lh;
      }
      const file = new File([doc.output("blob")], `struk-${done.id.slice(-6)}.pdf`, { type: "application/pdf" });
      const nav: any = navigator;
      if (nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: "Struk" }); return; }
      const url = URL.createObjectURL(file); const a = document.createElement("a"); a.href = url; a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch { (window as any).__showToast?.("err", "Gagal menyiapkan struk"); }
  }
  function printReceipt() { if (!done) return; if (printMode === "ble") { void printBluetooth(); return; } if (printMode === "pdf") { void sharePdf(); return; } window.print(); }
  if (done) return (<>
    <style dangerouslySetInnerHTML={{ __html: `@page{size:${mm}mm auto;margin:0}` }} />
    <div className="card" style={{ maxWidth: 420 }}><h2>Transaksi berhasil</h2><div className="row"><span>ID</span>{done.id}</div>
      <div className="row"><span>Total</span>{rp(done.totalRp)}</div><div className="row"><span>Kembalian</span><b>{rp(done.changeRp)}</b></div><br />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button className="btn" onClick={reset}>Transaksi baru</button><button className="btn t" onClick={() => printReceipt()}>Cetak struk</button></div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" }}><span style={{ fontSize: 12, color: "var(--muted)" }}>Metode cetak</span>
        <select className="field" style={{ margin: 0, width: "auto", padding: "6px 8px" }} value={printMode} onChange={(e) => chooseMode(e.target.value as typeof printMode)}>
          <option value="system">Sistem / AirPrint / Driver</option><option value="pdf">PDF (share / simpan)</option><option value="ble">Bluetooth langsung (BLE)</option></select></div>
      {printMode === "ble" && <div className="portal" style={{ margin: "8px 0 0" }}>{bluetoothSupported() ? "Pilih printer BLE saat diminta. Printer Bluetooth 2.0 klasik tidak muncul di Web Bluetooth." : "Browser ini tidak mendukung Web Bluetooth. Wajib Chrome di Android + alamat https. Safari/iPad tidak bisa."}</div>}
      {printMode === "ble" && <details style={{ marginTop: 8, fontSize: 12 }}><summary style={{ cursor: "pointer" }}>Log printer — lihat penyebab kalau gagal</summary><pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", background: "var(--card)", padding: 8, borderRadius: 8, maxHeight: 180, overflow: "auto" }}>{printLog.length ? printLog.map((e) => `${e.at} [${e.level === "err" ? "ERR" : "INFO"}] ${e.msg}`).join("\n") : "Belum ada log. Tekan Cetak struk."}</pre></details>}
      {isIOS && printMode !== "pdf" && <div className="portal" style={{ margin: "8px 0 0" }}>Di iPad/iPhone sebaiknya pakai PDF/AirPrint; Web Bluetooth tidak tersedia di Safari.</div>}</div>
    <div className="receipt" style={{ width: `${mm}mm`, padding: `${rpad}mm`, fontSize: rfs }}>
      {branchLogoUrl ? <div className="r-center"><img src={branchLogoUrl} alt="" style={{ maxWidth: "100%", maxHeight: mm === 80 ? 24 : 18, objectFit: "contain", margin: "0 auto 4px" }} /></div> : <div className="r-center r-bold">TheSystem</div>}
      {branchName && <div className="r-center">{branchName}</div>}
      {branchAddress && <div className="r-center">{branchAddress}</div>}
      <div className="r-center">{branchBranding}</div><div className="r-line" />
      <div className="r-row"><span>Tanggal</span><span>{new Date().toLocaleString("id-ID")}</span></div>
      <div className="r-row"><span>No</span><span>{done.id}</span></div><div className="r-line" />
      {lineData.map((l) => <div key={l.key}><div className="r-row"><span>{label(l)}</span><span>{rp(l.s.priceRp * l.qty)}</span></div>{lineBarbers(l) && <div className="portal" style={{ margin: "0 0 4px", fontSize: 10 }}>{lineBarbers(l)}</div>}</div>)}
      <div className="r-row"><span>Barber</span><span>{barberText || "-"}</span></div>
      {cust && <div className="r-row"><span>Pelanggan</span><span>{cust}</span></div>}
      <div className="r-line" />
      {disc > 0 && <div className="r-row"><span>Diskon</span><span>-{rp(disc)}</span></div>}
      <div className="r-row r-total"><span>Total</span><span>{rp(done.totalRp)}</span></div>
      <div className="r-row"><span>{pay === "qris" ? "QRIS" : "Tunai"}</span><span>{rp(done.cashReceivedRp ?? cash)}</span></div>
      <div className="r-row"><span>Kembalian</span><span>{rp(done.changeRp)}</span></div>
      <div className="r-line" /><div className="r-center">Terima kasih!</div>
    </div></>);
  return (<div className="pos">
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr)", gap: 16, alignItems: "start" }}>
      <div style={{ display: "grid", gap: 16 }}>
        <div className="card">
          <h2>1 · Pilih layanan</h2>
          <div className="svcgrid">{services.map((s) => { const count = lines.find((l) => l.serviceId === s.id)?.qty ?? 0; return (<div key={s.id} className={"svc" + (count ? " sel" : "")} title={s.name}>
            <div className="svcImg"><svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M20 5H4V19L13.2923 9.70649C13.6828 9.31595 14.3159 9.31591 14.7065 9.70641L20 15.0104V5ZM2 3.9934C2 3.44476 2.45531 3 2.9918 3H21.0082C21.556 3 22 3.44495 22 3.9934V20.0066C22 20.5552 21.5447 21 21.0082 21H2.9918C2.44405 21 2 20.5551 2 20.0066V3.9934ZM8 11C6.89543 11 6 10.1046 6 9C6 7.89543 6.89543 7 8 7C9.10457 7 10 7.89543 10 9C10 10.1046 9.10457 11 8 11Z" /></svg></div>
            <div className="svcTitle" title={s.name} aria-label={s.name}>{s.name.split(" ").map((w, i) => <span key={i}>{w}</span>)}</div>
            {s.loyaltyPoints ? <div style={{ position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: "50%", background: "#0D652D", color: "#fff", fontSize: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>{s.loyaltyPoints}</div> : null}
            <div className="svcAction"><span className="svcPrice">{rp(s.priceRp)}</span>
              <button type="button" className="svcBtn" onClick={() => addService(s)}>{count ? `Tambah (${count})` : "Pilih"}</button></div>
          </div>); })}</div>
        </div>
        <div className="card">
          <h2>2 · Pelayanan per layanan</h2>
          <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
            <input className="field" style={{ margin: 0, maxWidth: 200 }} placeholder="Cari barber" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className={"btn s" + (onlyAvail ? "" : " t")} onClick={() => setOnly(!onlyAvail)}>Hanya yang tersedia</button>
          </div>
          {!lineData.length && <div className="portal">Pilih layanan dulu di panel di atas, lalu atur jumlah dan barber di sini.</div>}
          <div style={{ display: "grid", gap: 12 }}>
            {lineData.map((l) => (<div key={l.key} style={{ border: "1px solid var(--line, #ddd)", borderRadius: 12, padding: 12 }}>
              <div className="row"><b>{l.s.name}</b><b>{rp(l.s.priceRp * l.qty)}</b></div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0" }}>
                <button type="button" className="btn s t" onClick={() => setQty(l.key, l.qty - 1)} disabled={l.qty <= 1}>−</button>
                <b style={{ minWidth: 24, textAlign: "center" }}>{l.qty}</b>
                <button type="button" className="btn s t" onClick={() => setQty(l.key, l.qty + 1)} disabled={l.qty >= 50}>+</button>
                <button type="button" className="btn s t" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>Hapus</button>
              </div>
              <div className="portal" style={{ margin: "0 0 8px" }}>Pilih barber: {l.artistIds.length}/{l.qty} terpilih. Boleh lebih sedikit kalau satu barber melayani beberapa.</div>
              <div className="grid tg">{shown.map((a) => { const on = l.artistIds.includes(a.id); return (<button key={a.id} className={"tile" + (on ? " sel" : "")} disabled={!on && l.artistIds.length >= l.qty} onClick={() => toggleArtist(l.key, a.id)}><b>{a.name}</b><span className={"pill " + (a.available ? "ok" : "mute")}>{a.available ? "Tersedia" : "Belum absen"}</span></button>); })}</div>
            </div>))}
          </div>
        </div>
      </div>
      <div className="card">
        <h2>3 · Ringkasan &amp; pembayaran</h2>
          {lineData.map((l) => <div className="row" key={l.key}><span>{label(l)}</span><span>{lineBarbers(l) || "—"}</span></div>)}
          <label htmlFor="c">Pelanggan (opsional)</label><input id="c" className="field" value={cust} onChange={(e) => setCust(e.target.value)} />
          <label htmlFor="d">Diskon (Rp)</label><input id="d" className="field" type="number" min={0} value={disc || ""} onChange={(e) => setDisc(Math.max(0, Math.min(subtotal, Math.floor(+e.target.value || 0))))} />
          <div className="row"><b>Total</b><b>{rp(total)}</b></div>
          <div style={{ display: "flex", gap: 8, margin: "8px 0" }}>
            <button type="button" className={"btn" + (pay === "cash" ? "" : " t")} onClick={() => setPay("cash")}>Tunai</button>
            <button type="button" className={"btn" + (pay === "qris" ? "" : " t")} onClick={() => setPay("qris")}>QRIS</button>
          </div>
          {pay === "cash" && (<>
            <label htmlFor="r" style={{ display: "block", marginTop: 8 }}>Tunai diterima (Rp)</label>
            <input id="r" ref={cashRef} className="field" inputMode="numeric" value={cash ? cash.toLocaleString("id-ID") : ""} onChange={(e) => {
              const input = e.target; const cursor = input.selectionStart ?? input.value.length;
              const digitsBefore = input.value.slice(0, cursor).replace(/[^0-9]/g, "").length;
              const digits = input.value.replace(/[^0-9]/g, "");
              const num = digits ? parseInt(digits, 10) : 0;
              const formatted = num ? num.toLocaleString("id-ID") : "";
              input.value = formatted;
              let pos = 0, count = 0;
              for (let i = 0; i < formatted.length; i++) { if (/\d/.test(formatted[i])) count++; pos = i + 1; if (count >= digitsBefore) break; }
              input.selectionStart = input.selectionEnd = pos;
              setCash(num);
            }} />
            <div className="cashgrid">{[1000, 5000, 10000, 20000, 50000, 100000].map((v) => (<button key={v} type="button" className="btn t" onClick={() => setCash((c) => c + v)}>{rp(v)}</button>))}</div>
            <div style={{ background: "var(--ok-bg, #C4EED0)", color: "var(--ok-fg, #0D652D)", borderRadius: 16, padding: "12px 16px", margin: "4px 0 12px" }}><small>Kembalian</small><div style={{ fontSize: 26, fontWeight: 600 }}>{lineData.length && change >= 0 ? rp(change) : "—"}</div></div>
          </>)}
          {pay === "qris" && (<div style={{ textAlign: "center", margin: "8px 0 12px" }}>
            {!qrisStatic && <div className="err">Set NEXT_PUBLIC_QRIS_STATIC di .env untuk QRIS dinamis.</div>}
            {qrisStatic && lineData.length > 0 && (<>{qrDataUrl ? <img src={qrDataUrl} alt="QRIS" style={{ maxWidth: "100%", height: "auto" }} /> : <div className="portal">Membuat QR…</div>}<div className="portal" style={{ marginTop: 8 }}>Scan QRIS untuk bayar {rp(total)}</div></>)}
          </div>)}
          {err && <div className="err" role="alert">{err}</div>}
          <button className="btn" disabled={busy || !lineData.length || lineData.some((l) => !l.artistIds.length) || cash < total} onClick={confirm}>{busy ? "Memproses…" : "Konfirmasi transaksi"}</button>
        </div>
    </div>
  </div>);
}
