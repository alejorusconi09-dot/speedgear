"use client";

import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { Card, NumCell, PageHeader } from "@/components/ui";
import { mlResult, money, pct, priceFor, productCost } from "@/lib/calc";

type Ch = "ml" | "cuotas" | "fuera";

export default function Calculadora() {
  const { products, params } = useData();
  const list = products.filter((p) => p.active);
  const [pid, setPid] = useState<string>("");
  const [cost, setCost] = useState<number>(0);
  const [price, setPrice] = useState<number>(0);
  const [ch, setCh] = useState<Ch>("ml");
  const [ship, setShip] = useState(true);
  const [ads, setAds] = useState(0);
  const [target, setTarget] = useState(20000);

  const pick = (id: string) => {
    setPid(id);
    const p = products.find((x) => x.id === id);
    if (!p) return;
    setCost(Math.round(productCost(p, params).total));
    setPrice((ch === "fuera" ? p.directPrice ?? p.price : p.price) ?? 0);
    setShip(p.freeShipping);
    setCh(p.offersCuotas ? "cuotas" : "ml");
  };

  const opts = { cuotas: ch === "cuotas", freeShipping: ship, ads, channel: ch === "fuera" ? ("fuera" as const) : ("ml" as const) };
  const r = mlResult(price, cost, params, opts);
  const suggested = priceFor(target, cost, params, opts);
  const parts = [
    { label: "Costo del producto", v: r.cost, c: "#64748B" },
    { label: "Comisión y cuotas ML", v: r.commission + r.cuotas, c: "#2563EB" },
    { label: "Envío", v: r.shipping, c: "#93C5FD" },
    { label: "Publicidad", v: r.ads, c: "#A78BFA" },
    { label: "Te queda", v: Math.max(0, r.net), c: "#EA580C" },
  ];

  return (
    <>
      <PageHeader kicker="Probá precios antes de publicar" title="Calculadora de rentabilidad" />
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Card title="Datos de la venta">
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Producto
            <select className="fld" value={pid} onChange={(e) => pick(e.target.value)}>
              <option value="">Producto nuevo (cargo el costo a mano)</option>
              {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Costo del producto<NumCell className="fld num" label="Costo" value={cost} onCommit={(v) => setCost(v ?? 0)} /></label>
            <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Precio de venta<NumCell className="fld num" label="Precio" value={price} onCommit={(v) => setPrice(v ?? 0)} /></label>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-[13px] font-semibold">Dónde la vendés</legend>
            <div className="grid grid-cols-3 gap-1.5">
              {([["ml", "ML sin cuotas"], ["cuotas", "ML con cuotas"], ["fuera", "Por fuera"]] as [Ch, string][]).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={ch === v} onClick={() => setCh(v)} className={`min-h-11 rounded-xl border text-[13px] font-semibold ${ch === v ? "border-ink bg-ink text-white" : "border-slate-300 bg-white text-slate-700"}`}>{l}</button>
              ))}
            </div>
          </fieldset>
          {ch !== "fuera" && (
            <button type="button" aria-pressed={ship} onClick={() => setShip(!ship)} className={`flex min-h-12 items-center justify-between rounded-xl border px-3.5 text-sm ${ship ? "border-ml bg-blue-50 text-ml-ink" : "border-slate-300 bg-white text-slate-700"}`}>
              <span>Envío gratis a tu cargo ({money(params.envio)})</span><strong>{ship ? "Sí" : "No"}</strong>
            </button>
          )}
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Publicidad por venta<NumCell className="fld num" label="Publicidad" value={ads} onCommit={(v) => setAds(v ?? 0)} /></label>
          <p className="text-xs text-slate-500">Comisión {pct(params.comision, 0)}, cuotas {pct(params.cuotas, 0)} y envío promedio salen de Parámetros en Productos y costos.</p>
        </Card>

        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-ink p-5 text-white flex flex-col gap-1.5">
            <span className="text-sm text-slate-300">Te queda por venta</span>
            <span className="num font-display text-[44px] font-bold leading-tight tracking-tight">{money(r.net)}</span>
            <span className={`num text-[15px] font-semibold ${r.margin < 0.3 ? "text-red-300" : "text-green-300"}`}>Margen {pct(r.margin)} sobre el precio</span>
          </div>
          <Card title="Cómo se reparte el precio">
            <div className="flex h-[22px] gap-0.5 overflow-hidden rounded-md">
              {parts.map((p) => <div key={p.label} title={`${p.label}: ${money(p.v)}`} style={{ flex: Math.max(0, p.v), background: p.c }} />)}
            </div>
            <div className="flex flex-col">
              {parts.map((p) => (
                <div key={p.label} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-sm">
                  <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.c }} />{p.label}</span>
                  <span className="num font-semibold">{money(p.v)}{price ? <span className="ml-2 font-normal text-slate-500">{pct(p.v / price, 0)}</span> : null}</span>
                </div>
              ))}
            </div>
          </Card>
          <section className="rounded-2xl border border-orange-200 bg-orange-50 p-5 flex flex-col gap-2.5">
            <h2 className="font-display text-base font-semibold">¿Qué precio necesito?</h2>
            <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Quiero ganar por venta<NumCell className="fld num" label="Ganancia buscada" value={target} onCommit={(v) => setTarget(v ?? 0)} /></label>
            <span className="num text-[15px]">Publicá a <strong className="text-xl text-fuera-ink">{money(suggested)}</strong> en este canal.</span>
            <button type="button" onClick={() => setPrice(Math.ceil(suggested / 100) * 100)} className="self-start min-h-9 text-sm font-semibold text-brand-ink hover:underline">Usar este precio arriba</button>
          </section>
        </div>
      </div>
    </>
  );
}
