"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useData } from "@/components/DataProvider";
import { Button, Card, NumCell, PageHeader } from "@/components/ui";
import {
  type Brand,
  type Quote,
  type QuoteLine,
  PAYMENTS,
  SIZES,
  addDays,
  adjustLabel,
  ars,
  defaultBrand,
  downloadQuotePdf,
  fmtDate,
  newLine,
  newQuote,
  quoteNo,
  quoteTotals,
} from "@/lib/quote";

const K_DRAFT = "speedgear-presupuesto-actual";
const K_HISTORY = "speedgear-presupuestos";
const K_BRAND = "speedgear-marca";

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

const noop = () => () => {};

export default function Presupuestos() {
  // Todo se guarda en este navegador: se arma recién en el cliente.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted) return <PageHeader kicker="Cotizá y mandale el PDF al cliente" title="Presupuestos" />;
  return <Editor />;
}

function Editor() {
  const { products } = useData();
  const [history, setHistory] = useState<Quote[]>(() => read(K_HISTORY, []));
  const nextNumber = () => Math.max(0, ...history.map((h) => h.number)) + 1;
  const [q, setQ] = useState<Quote>(() => read(K_DRAFT, null) ?? newQuote(Math.max(0, ...read<Quote[]>(K_HISTORY, []).map((h) => h.number)) + 1));
  const [brand, setBrandState] = useState<Brand>(() => ({ ...defaultBrand, ...read(K_BRAND, {}) }));
  const [busy, setBusy] = useState(false);
  const [logoErr, setLogoErr] = useState<string | null>(null);

  useEffect(() => localStorage.setItem(K_DRAFT, JSON.stringify(q)), [q]);
  const setBrand = (b: Brand) => {
    setBrandState(b);
    try {
      localStorage.setItem(K_BRAND, JSON.stringify(b));
    } catch {
      setLogoErr("El logo es muy pesado para guardarlo en este navegador. Probá con una imagen más chica.");
    }
  };

  const set = <K extends keyof Quote>(k: K, v: Quote[K]) => setQ((p) => ({ ...p, [k]: v }));
  const setLine = (id: string, patch: Partial<QuoteLine>) => setQ((p) => ({ ...p, lines: p.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  const t = quoteTotals(q);
  const catalog = products.filter((p) => p.active);

  const pickProduct = (l: QuoteLine, name: string) => {
    const p = catalog.find((x) => x.name === name);
    const price = p ? p.directPrice ?? p.price : null;
    setLine(l.id, { product: name, ...(price && !l.unit ? { unit: price } : {}) });
  };

  const download = async () => {
    setBusy(true);
    try {
      await downloadQuotePdf(q, brand);
      const h = [q, ...history.filter((x) => x.number !== q.number)].slice(0, 40);
      setHistory(h);
      localStorage.setItem(K_HISTORY, JSON.stringify(h));
    } finally {
      setBusy(false);
    }
  };

  const onLogo = (f: File | undefined) => {
    setLogoErr(null);
    if (!f) return;
    if (!/image\/(png|jpe?g)/.test(f.type)) return setLogoErr("Usá una imagen PNG o JPG.");
    if (f.size > 1_500_000) return setLogoErr("La imagen pesa más de 1,5 MB. Probá con una más chica.");
    const r = new FileReader();
    r.onload = () => setBrand({ ...brand, logo: String(r.result) });
    r.readAsDataURL(f);
  };

  const field = "flex flex-col gap-1.5 text-[13px] font-semibold";

  return (
    <>
      <PageHeader kicker="Cotizá y mandale el PDF al cliente" title="Presupuestos">
        <Button variant="ghost" onClick={() => setQ(newQuote(nextNumber()))}>
          Nuevo presupuesto
        </Button>
        <Button onClick={download} disabled={busy}>
          {busy ? "Armando PDF…" : "Descargar PDF"}
        </Button>
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)] items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <Card title="Cliente">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={field}>
                Nombre del cliente
                <input className="fld" value={q.client} onChange={(e) => set("client", e.target.value)} placeholder="Juan Pérez" />
              </label>
              <label className={field}>
                Contacto (opcional)
                <input className="fld" value={q.contact} onChange={(e) => set("contact", e.target.value)} placeholder="WhatsApp, email o ciudad" />
              </label>
            </div>
            <div className="grid gap-3 grid-cols-3">
              <label className={field}>
                Nº
                <NumCell className="fld num" label="Número de presupuesto" value={q.number} onCommit={(v) => set("number", Math.max(1, Math.round(v ?? 1)))} />
              </label>
              <label className={field}>
                Fecha
                <input className="fld" type="date" value={q.date} onChange={(e) => set("date", e.target.value)} />
              </label>
              <label className={field}>
                Validez (días)
                <NumCell className="fld num" label="Días de validez" value={q.validDays} onCommit={(v) => set("validDays", Math.max(0, Math.round(v ?? 0)))} />
              </label>
            </div>
          </Card>

          <Card title="Productos" action={<span className="text-xs text-slate-500">Elegí de tu lista o escribí uno nuevo</span>}>
            <datalist id="sg-products">
              {catalog.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
            <datalist id="sg-sizes">
              {SIZES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <div className="hidden md:grid grid-cols-[minmax(0,3fr)_minmax(0,1.1fr)_64px_minmax(0,1.2fr)_minmax(0,1.1fr)_36px] gap-2 px-1 text-xs font-semibold text-slate-500">
              <span>Producto</span>
              <span>Tamaño</span>
              <span>Cant.</span>
              <span>Precio por unidad</span>
              <span className="text-right">Precio por cantidad</span>
              <span />
            </div>
            <div className="flex flex-col gap-3 md:gap-2">
              {q.lines.map((l, i) => (
                <div key={l.id} className="grid grid-cols-2 md:grid-cols-[minmax(0,3fr)_minmax(0,1.1fr)_64px_minmax(0,1.2fr)_minmax(0,1.1fr)_36px] gap-2 items-center rounded-xl border border-slate-200 p-2.5 md:border-0 md:p-0">
                  <input className="fld col-span-2 md:col-span-1" list="sg-products" aria-label={`Producto ${i + 1}`} placeholder="Producto" value={l.product} onChange={(e) => pickProduct(l, e.target.value)} />
                  <input className="fld" list="sg-sizes" aria-label={`Tamaño ${i + 1}`} placeholder="Tamaño" value={l.size} onChange={(e) => setLine(l.id, { size: e.target.value })} />
                  <NumCell className="fld num" label={`Cantidad ${i + 1}`} value={l.qty} onCommit={(v) => setLine(l.id, { qty: Math.max(0, Math.round(v ?? 0)) })} />
                  <NumCell className="fld num" label={`Precio por unidad ${i + 1}`} placeholder="$ por unidad" value={l.unit || null} onCommit={(v) => setLine(l.id, { unit: v ?? 0 })} />
                  <span className="num text-right text-sm font-bold">{ars(l.qty * l.unit)}</span>
                  <button
                    type="button"
                    aria-label={`Quitar producto ${i + 1}`}
                    title="Quitar"
                    disabled={q.lines.length === 1}
                    onClick={() => set("lines", q.lines.filter((x) => x.id !== l.id))}
                    className="col-span-2 md:col-span-1 flex h-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-bad disabled:opacity-30"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
            <Button variant="ghost" className="self-start" onClick={() => set("lines", [...q.lines, newLine()])} disabled={q.lines.length >= 20}>
              + Agregar producto
            </Button>
            {q.lines.length >= 20 && <p className="text-xs text-slate-500">Hasta 20 productos para que entre en una hoja.</p>}
          </Card>

          <Card title="Pago y envío">
            <datalist id="sg-payments">
              {PAYMENTS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={field}>
                Forma de pago
                <input className="fld" list="sg-payments" value={q.payment} onChange={(e) => set("payment", e.target.value)} placeholder="Transferencia" />
              </label>
              <label className={field}>
                Descuento o recargo (%)
                <NumCell className="fld num" percent label="Descuento o recargo" placeholder="-10 descuento · 10 recargo" value={q.adjust || null} onCommit={(v) => set("adjust", v ?? 0)} />
              </label>
              <label className={field}>
                Costo de envío
                <NumCell className="fld num" label="Costo de envío" placeholder="0 = sin cargo" value={q.shipping || null} onCommit={(v) => set("shipping", v ?? 0)} />
              </label>
              <label className={field}>
                Detalle del envío (opcional)
                <input className="fld" value={q.shippingNote} onChange={(e) => set("shippingNote", e.target.value)} placeholder="Correo a domicilio" />
              </label>
              <label className={`${field} sm:col-span-2`}>
                Plazo de entrega (opcional)
                <input className="fld" value={q.delivery} onChange={(e) => set("delivery", e.target.value)} placeholder="5 a 7 días hábiles" />
              </label>
            </div>
          </Card>

          <Card title="Condiciones y notas">
            <textarea
              className="fld min-h-24 py-2.5"
              value={q.notes}
              onChange={(e) => set("notes", e.target.value)}
              placeholder="Ej.: 50 % de seña para empezar. Precios sujetos a cambios pasada la validez."
              aria-label="Condiciones y notas"
            />
          </Card>

          <details className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 group">
            <summary className="cursor-pointer font-display text-[17px] font-semibold">Tu marca en el PDF</summary>
            <p className="mt-1 text-xs text-slate-500">Se guarda en este navegador y se usa en todos los presupuestos.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className={field}>
                Nombre de la marca
                <input className="fld" value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} />
              </label>
              <label className={field}>
                Frase debajo del nombre
                <input className="fld" value={brand.tagline} onChange={(e) => setBrand({ ...brand, tagline: e.target.value })} />
              </label>
              <label className={field}>
                Instagram
                <input className="fld" value={brand.instagram} onChange={(e) => setBrand({ ...brand, instagram: e.target.value })} placeholder="@speedgear" />
              </label>
              <label className={field}>
                WhatsApp
                <input className="fld" value={brand.whatsapp} onChange={(e) => setBrand({ ...brand, whatsapp: e.target.value })} placeholder="11 1234-5678" />
              </label>
              <label className={`${field} sm:col-span-2`}>
                Email
                <input className="fld" value={brand.email} onChange={(e) => setBrand({ ...brand, email: e.target.value })} />
              </label>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50">
                  {brand.logo ? "Cambiar logo" : "Subir tu logo (PNG o JPG)"}
                  <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => onLogo(e.target.files?.[0])} />
                </label>
                {brand.logo && (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={brand.logo} alt="Tu logo" className="h-11 rounded-lg bg-ink p-1" />
                    <Button variant="danger" onClick={() => setBrand({ ...brand, logo: null })}>
                      Quitar logo
                    </Button>
                  </>
                )}
                {!brand.logo && <span className="text-xs text-slate-500">Sin logo se usa el ícono naranja de SpeedGear.</span>}
              </div>
              {logoErr && <p className="sm:col-span-2 text-sm text-bad">{logoErr}</p>}
            </div>
          </details>
        </div>

        <div className="flex flex-col gap-4 xl:sticky xl:top-6 min-w-0">
          <div className="rounded-2xl bg-ink p-5 text-white flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-sm text-slate-300">Total del presupuesto</span>
              <span className="num font-display text-[34px] font-bold leading-tight">{ars(t.total)}</span>
              <span className="text-xs text-slate-400">
                {t.units} unidades · {q.shipping ? `envío ${ars(q.shipping)}` : "envío sin cargo"}
                {q.adjust ? ` · ${adjustLabel(q.adjust).toLowerCase()}` : ""}
              </span>
            </div>
            <Button onClick={download} disabled={busy} className="shrink-0">
              {busy ? "Armando…" : "Descargar PDF"}
            </Button>
          </div>
          <div>
            <span className="mb-2 block text-[13px] font-semibold text-slate-600">Así se ve el PDF (1 hoja A4)</span>
            <Preview q={q} brand={brand} />
          </div>
          {history.length > 0 && (
            <Card title="Últimos presupuestos">
              <ul className="flex flex-col">
                {history.slice(0, 8).map((h) => (
                  <li key={h.number} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-sm">
                    <span className="min-w-0 truncate">
                      <strong className="num">Nº {quoteNo(h.number)}</strong> · {h.client || "Sin nombre"} <span className="text-slate-500">· {fmtDate(h.date)}</span>
                    </span>
                    <span className="flex items-center gap-3 shrink-0">
                      <span className="num font-semibold">{ars(quoteTotals(h).total)}</span>
                      <button type="button" className="min-h-9 font-semibold text-brand-ink hover:underline" onClick={() => setQ(h)}>
                        Abrir
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

/** Vista previa que copia el diseño del PDF. Medidas en mm de la hoja (210 mm = ancho del recuadro). */
function Preview({ q, brand }: { q: Quote; brand: Brand }) {
  const mm = (n: number) => `${(n * 100) / 210}cqw`;
  const t = quoteTotals(q);
  const rowH = Math.min(10, (297 - 16 - 62 - 101) / Math.max(1, t.lines.length));
  const fs = Math.max(6, Math.min(10, rowH * 1.05));
  const pt = (n: number) => mm(n * 0.3528);
  const lbl = { fontSize: pt(7.5), letterSpacing: mm(0.4) } as const;
  const contacts = [brand.instagram && `Instagram ${brand.instagram.startsWith("@") ? brand.instagram : "@" + brand.instagram}`, brand.whatsapp && `WhatsApp ${brand.whatsapp}`, brand.email].filter(Boolean).join("   ·   ");

  return (
    <div className="overflow-hidden rounded-lg shadow-[0_4px_24px_rgba(15,23,42,.15)] ring-1 ring-slate-200" style={{ containerType: "inline-size" }}>
      <div className="relative flex flex-col bg-white text-ink" style={{ aspectRatio: "210 / 297", fontFamily: "Helvetica, Arial, sans-serif" }}>
        {/* encabezado */}
        <div className="relative flex items-center justify-between overflow-hidden bg-ink" style={{ height: mm(44), padding: `0 ${mm(14)}`, borderBottom: `${mm(1.6)} solid #ea580c` }}>
          {[0, 9, 18].map((dx, i) => (
            <div key={dx} className="absolute top-0 bg-brand" style={{ left: mm(112 + dx), width: mm(20), height: "100%", clipPath: "polygon(70% 0, 100% 0, 30% 100%, 0 100%)", opacity: 0.35 + i * 0.25 }} />
          ))}
          <div className="relative flex items-center" style={{ gap: mm(5) }}>
            {brand.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brand.logo} alt="" style={{ height: mm(22), maxWidth: mm(40), objectFit: "contain" }} />
            ) : (
              <div className="flex items-center justify-center bg-brand" style={{ width: mm(22), height: mm(22), borderRadius: mm(4) }}>
                <svg viewBox="0 0 24 24" style={{ width: "70%" }} fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 14l4-4" />
                  <path d="M3.3 19a10 10 0 1 1 17.4 0" />
                </svg>
              </div>
            )}
            <div className="flex flex-col" style={{ gap: mm(1.5) }}>
              <span className="font-bold leading-none text-white" style={{ fontSize: pt(24) }}>
                {(brand.name || "SpeedGear").toUpperCase()}
              </span>
              {brand.tagline && <span className="leading-none text-slate-400" style={{ fontSize: pt(9) }}>{brand.tagline}</span>}
            </div>
          </div>
          <div className="relative flex flex-col items-end leading-tight" style={{ gap: mm(0.8) }}>
            <span className="font-bold text-white" style={{ fontSize: pt(17) }}>PRESUPUESTO</span>
            <span className="font-bold text-brand" style={{ fontSize: pt(11) }}>Nº {quoteNo(q.number)}</span>
            <span className="text-slate-300" style={{ fontSize: pt(9) }}>Fecha {fmtDate(q.date)}</span>
            <span className="text-slate-300" style={{ fontSize: pt(9) }}>Válido hasta {fmtDate(addDays(q.date, q.validDays))}</span>
          </div>
        </div>

        {/* cliente */}
        <div className="grid grid-cols-2" style={{ gap: mm(6), margin: `${mm(7.4)} ${mm(14)} 0`, height: mm(30) }}>
          <div className="relative flex flex-col justify-center bg-ground" style={{ borderRadius: mm(3), padding: `0 ${mm(6)}`, gap: mm(1.5) }}>
            <div className="absolute left-0 bg-brand" style={{ top: mm(4), bottom: mm(4), width: mm(1.2) }} />
            <span className="font-bold text-brand" style={lbl}>CLIENTE</span>
            <span className="truncate font-bold" style={{ fontSize: pt(14) }}>{q.client || "-"}</span>
            {q.contact && <span className="truncate text-slate-500" style={{ fontSize: pt(9) }}>{q.contact}</span>}
          </div>
          <div className="flex flex-col justify-center bg-ground" style={{ borderRadius: mm(3), padding: `0 ${mm(6)}`, gap: mm(2.5) }}>
            {[["FORMA DE PAGO", q.payment || "-"], ...(q.delivery ? [["ENTREGA", q.delivery]] : []), ["UNIDADES", String(t.units)]].map(([k, v]) => (
              <div key={k} className="flex items-baseline">
                <span className="shrink-0 font-bold text-brand" style={{ ...lbl, width: mm(30) }}>{k}</span>
                <span className="truncate font-bold" style={{ fontSize: pt(10) }}>{v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* tabla */}
        <div style={{ margin: `${mm(9)} ${mm(14)} 0` }}>
          <div className="grid items-center bg-ink font-bold text-white" style={{ gridTemplateColumns: "48% 17% 12% 11% 12%", height: mm(9), borderRadius: mm(2), padding: `0 ${mm(4)}`, fontSize: pt(8.5) }}>
            <span>PRODUCTO</span>
            <span>TAMAÑO</span>
            <span className="text-center">CANT.</span>
            <span className="text-right whitespace-nowrap">PRECIO UNIT.</span>
            <span className="text-right">SUBTOTAL</span>
          </div>
          {t.lines.map((l, i) => (
            <div key={l.id} className="grid items-center border-b border-slate-200" style={{ gridTemplateColumns: "48% 17% 12% 11% 12%", height: mm(rowH), padding: `0 ${mm(4)}`, fontSize: pt(fs), background: i % 2 ? "#fafafa" : undefined }}>
              <span className="truncate font-bold">{l.product || "-"}</span>
              <span className="truncate text-slate-500">{l.size || "-"}</span>
              <span className="text-center">{l.qty}</span>
              <span className="num text-right whitespace-nowrap">{ars(l.unit)}</span>
              <span className="num text-right font-bold whitespace-nowrap">{ars(l.qty * l.unit)}</span>
            </div>
          ))}
        </div>

        {/* notas + totales */}
        <div className="flex justify-between" style={{ margin: `${mm(8)} ${mm(14)} 0`, gap: mm(14) }}>
          <div className="flex min-w-0 flex-1 flex-col" style={{ gap: mm(2) }}>
            {q.notes.trim() && (
              <>
                <span className="font-bold text-brand" style={lbl}>CONDICIONES Y NOTAS</span>
                <p className="whitespace-pre-wrap text-slate-700" style={{ fontSize: pt(8.5), lineHeight: 1.35, display: "-webkit-box", WebkitLineClamp: 9, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                  {q.notes.trim()}
                </p>
              </>
            )}
          </div>
          <div className="flex shrink-0 flex-col" style={{ width: mm(78), gap: mm(2.3) }}>
            {[
              ["Subtotal productos", ars(t.subtotal)],
              ...(q.adjust ? [[adjustLabel(q.adjust), ars(t.adjust)]] : []),
              [q.shippingNote ? `Envío · ${q.shippingNote}` : "Envío", q.shipping ? ars(q.shipping) : "Sin cargo"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between" style={{ fontSize: pt(9.5), paddingLeft: mm(4), gap: mm(2) }}>
                <span className="truncate text-slate-500">{k}</span>
                <span className="num shrink-0 font-bold">{v}</span>
              </div>
            ))}
            <div className="flex items-center justify-between bg-brand font-bold text-white" style={{ height: mm(15), borderRadius: mm(3), padding: `0 ${mm(4)} 0 ${mm(5)}`, marginTop: mm(1) }}>
              <span style={{ fontSize: pt(11) }}>TOTAL</span>
              <span className="num" style={{ fontSize: pt(18) }}>{ars(t.total)}</span>
            </div>
          </div>
        </div>

        {/* pie */}
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-ink" style={{ height: mm(16), padding: `0 ${mm(14)}`, borderTop: `${mm(0.8)} solid #ea580c` }}>
          <span className="font-bold text-brand" style={{ fontSize: pt(10) }}>¡Gracias por elegirnos!</span>
          <span className="truncate text-slate-200" style={{ fontSize: pt(8.5), maxWidth: mm(125), whiteSpace: "pre" }}>{contacts}</span>
        </div>
      </div>
    </div>
  );
}
