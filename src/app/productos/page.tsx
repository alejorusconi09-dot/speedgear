"use client";

import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { Button, Card, NumCell, PageHeader } from "@/components/ui";
import { businessExpenses, formatDate, gramCost, hourCost, recentCierres, mlResult, money, newId, pct, personalExpenses, productCost } from "@/lib/calc";
import { exportWorkbook, parseMlInvoiceFile, parseProductsFile, type InvoiceResult } from "@/lib/excel";
import { seedProducts } from "@/lib/seed";
import type { Expense, Params, Product } from "@/lib/types";

type Tab = "margen" | "costos" | "gastos" | "parametros";

const blankProduct = (): Product => ({
  id: newId(),
  name: "Producto nuevo",
  kind: "otro",
  units: 1,
  frameUsd: 0,
  frameArs: 0,
  grams: 0,
  items: [{ name: "Embalaje", amount: 0 }],
  fixedCost: null,
  price: null,
  directPrice: null,
  mlItemId: "",
  offersCuotas: false,
  freeShipping: true,
  active: true,
  note: "",
});

function ProductEditor({ product, onClose }: { product: Product; onClose: () => void }) {
  const { params, save, remove } = useData();
  const [p, setP] = useState<Product>(product);
  const set = (patch: Partial<Product>) => setP((x) => ({ ...x, ...patch }));
  const c = productCost(p, params);
  const r = p.price ? mlResult(p.price, c.total, params, { cuotas: p.offersCuotas, freeShipping: p.freeShipping }) : null;

  return (
    <Card title={product.name === "Producto nuevo" ? "Nuevo producto" : `Editar: ${product.name}`} className="border-orange-300">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium lg:col-span-2">Nombre<input className="fld" value={p.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Tipo
          <select className="fld" value={p.kind} onChange={(e) => set({ kind: e.target.value as Product["kind"] })}>
            <option value="cuadro">Cuadro</option><option value="3d">Impreso 3D</option><option value="otro">Otro</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Publicaciones ML (MLA…, separadas por coma)<input className="fld" value={p.mlItemId} onChange={(e) => set({ mlItemId: e.target.value })} /></label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Unidades por venta<NumCell className="fld num" label="Unidades" value={p.units} onCommit={(v) => set({ units: Math.max(1, v ?? 1) })} /></label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Cuadro importado (USD c/u)<NumCell className="fld num" label="Cuadro USD" value={p.frameUsd} onCommit={(v) => set({ frameUsd: v ?? 0 })} /></label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Cuadro en pesos (total)<NumCell className="fld num" label="Cuadro ARS" value={p.frameArs} onCommit={(v) => set({ frameArs: v ?? 0 })} /></label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Gramos de filamento<NumCell className="fld num" label="Gramos" value={p.grams} onCommit={(v) => set({ grams: v ?? 0 })} /></label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Horas de impresión (luz)<NumCell className="fld num" label="Horas de impresión" placeholder="0" value={p.printHours ?? null} onCommit={(v) => set({ printHours: v ?? 0 })} /></label>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold">Insumos por venta</span>
        {p.items.map((it, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_130px_auto] gap-2">
            <input className="cell cell-text" aria-label="Insumo" value={it.name} onChange={(e) => set({ items: p.items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            <NumCell label={`Monto de ${it.name}`} value={it.amount} onCommit={(v) => set({ items: p.items.map((x, j) => (j === i ? { ...x, amount: v ?? 0 } : x)) })} />
            <button type="button" className="min-h-9 px-2 text-sm text-slate-500 hover:text-bad" onClick={() => set({ items: p.items.filter((_, j) => j !== i) })}>Quitar</button>
          </div>
        ))}
        <button type="button" className="self-start min-h-9 text-sm font-semibold text-brand-ink hover:underline" onClick={() => set({ items: [...p.items, { name: "", amount: 0 }] })}>+ Agregar insumo</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Costo fijo (reemplaza el cálculo)<NumCell className="fld num" label="Costo fijo" placeholder="Vacío = calcular" value={p.fixedCost} onCommit={(v) => set({ fixedCost: v })} /></label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Precio en ML<NumCell className="fld num" label="Precio ML" value={p.price} onCommit={(v) => set({ price: v })} /></label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Precio por fuera<NumCell className="fld num" label="Precio directo" value={p.directPrice} onCommit={(v) => set({ directPrice: v })} /></label>
        <div className="flex flex-col gap-2 text-[13px] font-medium justify-end">
          <label className="flex items-center gap-2 min-h-7"><input type="checkbox" checked={p.offersCuotas} onChange={(e) => set({ offersCuotas: e.target.checked })} />Ofrece cuotas</label>
          <label className="flex items-center gap-2 min-h-7"><input type="checkbox" checked={p.freeShipping} onChange={(e) => set({ freeShipping: e.target.checked })} />Envío gratis a mi cargo</label>
          <label className="flex items-center gap-2 min-h-7"><input type="checkbox" checked={p.active} onChange={(e) => set({ active: e.target.checked })} />Se vende hoy</label>
        </div>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium sm:col-span-2 lg:col-span-4">Nota<input className="fld" value={p.note} onChange={(e) => set({ note: e.target.value })} /></label>
      </div>

      {p.fixedCost != null && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
          <span className="num">
            Estás usando el <strong>costo fijo de {money(p.fixedCost)}</strong>, así que el cuadro, el filamento y los insumos de arriba <strong>no se suman</strong>. Con el cálculo daría <strong>{money(c.computed)}</strong> (cuadro {money(c.frame)} + filamento {money(c.filament)}{c.light ? ` + luz ${money(c.light)}` : ""} + insumos {money(c.items)}).
          </span>
          <Button variant="dark" onClick={() => set({ fixedCost: null })}>Usar el cálculo</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-slate-50 p-3 text-sm">
        <span className="num">Costo por venta: <strong>{money(c.total)}</strong>{p.units > 1 && <> ({money(c.perUnit)} c/u)</>}</span>
        {p.grams > 0 && <span className="num">Filamento: {money(c.filament)}</span>}
        {c.light > 0 && <span className="num">Luz: {money(c.light)}</span>}
        {r && <span className="num">Te queda en ML: <strong className={r.margin < 0.3 ? "text-bad" : "text-good"}>{money(r.net)} ({pct(r.margin)})</strong></span>}
      </div>

      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="danger" onClick={() => { if (window.confirm(`¿Borrar ${p.name}?`)) { remove("products", [p.id]); onClose(); } }}>Borrar producto</Button>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="dark" onClick={async () => { await save("products", [p]); onClose(); }}>Guardar</Button>
        </div>
      </div>
    </Card>
  );
}

function MargenTable({ onEdit, showInactive }: { onEdit: (p: Product) => void; showInactive: boolean }) {
  const { products, params, save } = useData();
  const list = products.filter((p) => showInactive || p.active);
  const upd = (p: Product, patch: Partial<Product>) => save("products", [{ ...p, ...patch }]);
  return (
    <table className="w-full min-w-[980px] text-[13px]">
      <thead>
        <tr className="border-b border-slate-200 text-slate-600">
          {["Producto", "Precio ML", "Costo", "Comisión", "Cuotas", "Envío", "Te queda", "Margen", "Precio por fuera"].map((h, i) => (
            <th key={h} className={`px-1.5 py-2.5 font-medium whitespace-nowrap ${i ? "text-right" : "text-left"}`}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {list.map((p) => {
          const cost = productCost(p, params).total;
          const r = p.price ? mlResult(p.price, cost, params, { cuotas: p.offersCuotas, freeShipping: p.freeShipping }) : null;
          return (
            <tr key={p.id} className={`border-b border-slate-100 ${p.active ? "" : "opacity-50"}`}>
              <td className="px-1.5 py-1.5 min-w-[220px]">
                <button type="button" onClick={() => onEdit(p)} className="text-left font-medium hover:text-brand-ink hover:underline">{p.name}</button>
                {p.mlItemId && <span className="block text-xs text-slate-500">{p.mlItemId}</span>}
              </td>
              <td className="px-1.5 py-1.5 w-[120px]"><NumCell label={`Precio de ${p.name}`} value={p.price} placeholder="Cargar" onCommit={(v) => upd(p, { price: v })} /></td>
              <td className="num px-1.5 py-1.5 text-right">{money(cost)}</td>
              <td className="num px-1.5 py-1.5 text-right">{r ? money(r.commission) : "—"}</td>
              <td className="px-1.5 py-1.5 text-right">
                <button type="button" className="min-h-8 rounded-md px-2 hover:bg-slate-100 num" onClick={() => upd(p, { offersCuotas: !p.offersCuotas })} aria-label={`Cuotas de ${p.name}: ${p.offersCuotas ? "sí" : "no"}`}>{p.offersCuotas ? (r ? money(r.cuotas) : "Sí") : "No"}</button>
              </td>
              <td className="px-1.5 py-1.5 text-right">
                <button type="button" className="min-h-8 rounded-md px-2 hover:bg-slate-100 num" onClick={() => upd(p, { freeShipping: !p.freeShipping })} aria-label={`Envío gratis de ${p.name}: ${p.freeShipping ? "sí" : "no"}`}>{p.freeShipping ? money(params.envio) : "No"}</button>
              </td>
              <td className="num px-1.5 py-1.5 text-right font-bold">{r ? money(r.net) : "—"}</td>
              <td className={`num px-1.5 py-1.5 text-right font-bold ${r ? (r.margin < 0.3 ? "text-bad" : r.margin >= 0.45 ? "text-good" : "") : ""}`}>{r ? pct(r.margin) : "—"}</td>
              <td className="px-1.5 py-1.5 w-[120px]"><NumCell label={`Precio por fuera de ${p.name}`} value={p.directPrice} placeholder="—" onCommit={(v) => upd(p, { directPrice: v })} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function CostosTable({ onEdit, showInactive }: { onEdit: (p: Product) => void; showInactive: boolean }) {
  const { products, params, save } = useData();
  const list = products.filter((p) => showInactive || p.active);
  const upd = (p: Product, patch: Partial<Product>) => save("products", [{ ...p, ...patch }]);
  return (
    <table className="w-full min-w-[900px] text-[13px]">
      <thead>
        <tr className="border-b border-slate-200 text-slate-600">
          {["Producto", "Unid.", "Cuadro USD c/u", "Cuadro ARS", "Gramos", "Filamento", "Insumos", "Costo venta", "Por unidad"].map((h, i) => (
            <th key={h} className={`px-1.5 py-2.5 font-medium whitespace-nowrap ${i ? "text-right" : "text-left"}`}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {list.map((p) => {
          const c = productCost(p, params);
          return (
            <tr key={p.id} className={`border-b border-slate-100 ${p.active ? "" : "opacity-50"}`}>
              <td className="px-1.5 py-1.5 min-w-[220px]">
                <button type="button" onClick={() => onEdit(p)} className="text-left font-medium hover:text-brand-ink hover:underline">{p.name}</button>
                {p.fixedCost != null && <span className="block text-xs text-slate-500">Costo fijo cargado a mano</span>}
              </td>
              <td className="px-1.5 py-1.5 w-[70px]"><NumCell label="Unidades" value={p.units} onCommit={(v) => upd(p, { units: Math.max(1, v ?? 1) })} /></td>
              <td className="px-1.5 py-1.5 w-[110px]"><NumCell label="Cuadro USD" value={p.frameUsd || null} placeholder="—" onCommit={(v) => upd(p, { frameUsd: v ?? 0 })} /></td>
              <td className="num px-1.5 py-1.5 text-right">{c.frame ? money(c.frame) : "—"}</td>
              <td className="px-1.5 py-1.5 w-[90px]"><NumCell label="Gramos" value={p.grams || null} placeholder="—" onCommit={(v) => upd(p, { grams: v ?? 0 })} /></td>
              <td className="num px-1.5 py-1.5 text-right">{c.filament ? money(c.filament) : "—"}</td>
              <td className="num px-1.5 py-1.5 text-right">
                <button type="button" onClick={() => onEdit(p)} className="min-h-8 rounded-md px-2 hover:bg-slate-100" title={p.items.map((i) => `${i.name}: ${money(i.amount)}`).join("\n")}>{money(c.items)}</button>
              </td>
              <td className="num px-1.5 py-1.5 text-right font-bold">{money(c.total)}</td>
              <td className="num px-1.5 py-1.5 text-right font-bold">{money(c.perUnit)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function FacturasML() {
  const { expenses, save, remove } = useData();
  const cierres = recentCierres(12);
  const [sel, setSel] = useState(cierres[0].from);
  const facturas = expenses.filter((e) => e.cierre).sort((a, b) => b.cierre!.localeCompare(a.cierre!));
  const label = (from: string) => {
    const c = cierres.find((x) => x.from === from);
    const [y, m] = from.split("-").map(Number);
    const to = c?.to ?? new Date(Date.UTC(y, m, 7)).toISOString().slice(0, 10);
    return `${formatDate(from)} al ${formatDate(to)}`;
  };
  const existing = facturas.find((f) => f.cierre === sel);
  const [inv, setInv] = useState<InvoiceResult | null>(null);
  const [invErr, setInvErr] = useState<string | null>(null);
  const [invMsg, setInvMsg] = useState<string | null>(null);
  const saveInvoice = async (r: InvoiceResult) => {
    const note = r.parts.map((x) => `${x.label} ${money(x.amount)}`).join(" + ");
    const prev = facturas.find((f) => f.cierre === r.cierre);
    await save("expenses", [{ id: prev?.id ?? newId(), name: "Factura MercadoLibre", amount: Math.round(r.total), type: "Negocio", note, cierre: r.cierre, ads: Math.round(r.parts.find((x) => /publicidad/i.test(x.label))?.amount ?? 0) }]);
    setInv(null);
    setInvMsg(`Listo: se cargaron ${money(r.total)} en el cierre ${label(r.cierre)}.`);
  };
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4">
      <div>
        <h3 className="font-display text-base font-semibold">Factura de MercadoLibre de cada cierre</h3>
        <p className="text-[13px] text-slate-600">
          Anotá lo que pagás el 7 (publicidad, Full y otros cargos que ML no te descontó en cada venta). Se resta de la ganancia de ese cierre. No pongas la comisión ni los envíos de las ventas: esos ya están restados.
        </p>
      </div>
      <div className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3">
        <label className="flex flex-col gap-1.5 text-[13px] text-slate-700">
          <span><strong>Opción rápida:</strong> subí el &quot;Reporte de Facturación de MercadoLibre&quot; (Excel) y se carga solo, con el desglose. No hace falta subir el de Pagos ni el de Full.</span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="text-[13px] file:mr-3 file:rounded-lg file:border-0 file:bg-ink file:px-3 file:py-2 file:text-white file:font-semibold"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              setInvErr(null);
              setInvMsg(null);
              setInv(null);
              if (!f) return;
              try {
                setInv(await parseMlInvoiceFile(f));
              } catch (err) {
                setInvErr(err instanceof Error ? err.message : String(err));
              }
            }}
          />
        </label>
        {invErr && <p className="text-[13px] text-bad">{invErr}</p>}
        {invMsg && <p className="text-[13px] font-semibold text-good">{invMsg}</p>}
        {inv && (
          <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 text-[13px]">
            <p>
              Cargos del {formatDate(inv.from)} al {formatDate(inv.to)} → cierre <strong>{label(inv.cierre)}</strong>
            </p>
            <ul className="flex flex-col gap-1">
              {inv.parts.map((x) => (
                <li key={x.label} className="flex justify-between gap-4 num">
                  <span>{x.label}</span>
                  <span>{money(x.amount)}</span>
                </li>
              ))}
              <li className="flex justify-between gap-4 border-t border-slate-200 pt-1 font-semibold num">
                <span>Total a restar de ese cierre</span>
                <span>{money(inv.total)}</span>
              </li>
            </ul>
            <p className="text-slate-500 num">
              No se cuentan {money(inv.alreadyCharged)} de comisiones, envíos y cuotas: ML ya te los descontó en cada venta. Los cargos anulados tampoco se cuentan.
            </p>
            <div className="flex gap-2">
              <Button variant="dark" onClick={() => saveInvoice(inv)}>
                {facturas.some((f) => f.cierre === inv.cierre) ? "Reemplazar la factura de ese cierre" : "Guardar factura"}
              </Button>
              <Button variant="ghost" onClick={() => setInv(null)}>Cancelar</Button>
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[13px] text-slate-600">
          O cargala a mano · Cierre
          <select className="cell cell-text min-h-10" value={sel} onChange={(e) => setSel(e.target.value)}>
            {cierres.map((c) => (
              <option key={c.from} value={c.from}>{label(c.from)}</option>
            ))}
          </select>
        </label>
        <Button
          variant="ghost"
          onClick={() => {
            if (!existing) save("expenses", [{ id: newId(), name: "Factura MercadoLibre", amount: 0, type: "Negocio", note: "", cierre: sel }]);
          }}
        >
          {existing ? "Ya cargada (editala abajo)" : "+ Cargar factura de este cierre"}
        </Button>
      </div>
      {facturas.length > 0 && (
        <table className="w-full min-w-[520px] text-[13px]">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-600">
              <th className="px-1.5 py-2 font-medium">Cierre</th>
              <th className="px-1.5 py-2 text-right font-medium">Monto de la factura</th>
              <th className="px-1.5 py-2 font-medium">Nota</th>
              <th className="px-1.5 py-2"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {facturas.map((f) => (
              <tr key={f.id} className="border-b border-slate-100">
                <td className="px-1.5 py-1.5 num whitespace-nowrap">{label(f.cierre!)}</td>
                <td className="px-1.5 py-1.5 w-[160px]"><NumCell label={`Factura del cierre ${label(f.cierre!)}`} value={f.amount} onCommit={(v) => save("expenses", [{ ...f, amount: v ?? 0 }])} /></td>
                <td className="px-1.5 py-1.5"><input key={f.note} className="cell cell-text" aria-label="Nota" placeholder="Ej: publicidad 80.000 + Full 12.000" defaultValue={f.note} onBlur={(ev) => ev.target.value !== f.note && save("expenses", [{ ...f, note: ev.target.value }])} /></td>
                <td className="px-1.5 py-1.5 text-right"><button type="button" className="min-h-9 px-2 text-slate-500 hover:text-bad" onClick={() => remove("expenses", [f.id])}>Quitar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Gastos() {
  const { expenses: all, save, remove } = useData();
  const expenses = all.filter((e) => !e.cierre && !e.date);
  const upd = (e: Expense, patch: Partial<Expense>) => save("expenses", [{ ...e, ...patch }]);
  return (
    <div className="flex flex-col gap-3">
      <FacturasML />
      <h3 className="mt-2 font-display text-base font-semibold">Gastos fijos de todos los meses</h3>
      <table className="w-full min-w-[640px] text-[13px]">
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-600">
            <th className="px-1.5 py-2.5 font-medium">Concepto</th>
            <th className="px-1.5 py-2.5 text-right font-medium">Monto mensual</th>
            <th className="px-1.5 py-2.5 font-medium">Tipo</th>
            <th className="px-1.5 py-2.5 font-medium">Nota</th>
            <th className="px-1.5 py-2.5"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {expenses.map((e) => (
            <tr key={e.id} className="border-b border-slate-100">
              <td className="px-1.5 py-1.5 min-w-[200px]"><input key={e.name} className="cell cell-text" aria-label="Concepto" defaultValue={e.name} onBlur={(ev) => ev.target.value !== e.name && upd(e, { name: ev.target.value })} /></td>
              <td className="px-1.5 py-1.5 w-[140px]"><NumCell label={`Monto de ${e.name}`} value={e.amount} onCommit={(v) => upd(e, { amount: v ?? 0 })} /></td>
              <td className="px-1.5 py-1.5 w-[130px]">
                <select className="cell cell-text" aria-label="Tipo" value={e.type} onChange={(ev) => upd(e, { type: ev.target.value as Expense["type"] })}>
                  <option>Negocio</option><option>Personal</option>
                </select>
              </td>
              <td className="px-1.5 py-1.5 text-slate-600">{e.note}</td>
              <td className="px-1.5 py-1.5 text-right"><button type="button" className="min-h-9 px-2 text-slate-500 hover:text-bad" onClick={() => remove("expenses", [e.id])}>Quitar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="self-start min-h-9 text-sm font-semibold text-brand-ink hover:underline" onClick={() => save("expenses", [{ id: newId(), name: "Gasto nuevo", amount: 0, type: "Negocio", note: "" }])}>+ Agregar gasto</button>
      <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-3">
        <span className="num">Gastos del negocio: <strong>{money(businessExpenses(expenses))}</strong></span>
        <span className="num">Gastos personales: <strong>{money(personalExpenses(expenses))}</strong></span>
        <span className="num">Total: <strong>{money(expenses.reduce((a, e) => a + e.amount, 0))}</strong></span>
      </div>
    </div>
  );
}

function Parametros() {
  const { params, save } = useData();
  const upd = (patch: Partial<Params>) => save("params", [{ ...params, ...patch }]);
  const fields: { k: keyof Params; label: string; hint: string; percent?: boolean }[] = [
    { k: "dolar", label: "Dólar del importador", hint: "ARS por USD" },
    { k: "rollo", label: "Rollo de filamento", hint: "ARS por rollo" },
    { k: "pesoRollo", label: "Peso del rollo", hint: "gramos" },
    { k: "falla", label: "Porcentaje de falla", hint: "sobre los gramos de cada pieza", percent: true },
    { k: "comision", label: "Comisión ML", hint: "varía por categoría y precio", percent: true },
    { k: "cuotas", label: "Costo por ofrecer cuotas", hint: "solo si la publicación ofrece cuotas", percent: true },
    { k: "envio", label: "Envío gratis promedio", hint: "ARS por venta" },
    { k: "objetivo", label: "Objetivo de ganancia mensual", hint: "neto, después de gastos del negocio" },
    { k: "kwh", label: "Precio del kWh de luz", hint: "ARS, de tu factura de EPEC" },
    { k: "printerW", label: "Consumo de la impresora", hint: "W imprimiendo (A1 con PLA ≈ 95)" },
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {fields.map((f) => (
          <label key={f.k} className="flex flex-col gap-1.5 text-[13px] font-medium">
            {f.label}
            <NumCell label={f.label} value={params[f.k] as number} percent={f.percent} onCommit={(v) => upd({ [f.k]: v ?? 0 })} />
            <span className="text-xs font-normal text-slate-500">{f.hint}</span>
          </label>
        ))}
      </div>
      <span className="num rounded-xl bg-slate-50 p-3 text-sm">Costo por gramo con falla: <strong>{money(gramCost(params) * 100)}</strong> cada 100 g · Luz: <strong>{money(hourCost(params))}</strong> por hora de impresión</span>
    </div>
  );
}

function ImportProducts() {
  const { products, save } = useData();
  const [msg, setMsg] = useState<string | null>(null);
  const missing = seedProducts.filter((s) => !products.some((p) => p.id === s.id || p.name === s.name));
  return (
    <>
      {missing.length > 0 && (
        <Button variant="ghost" onClick={async () => { await save("products", missing); setMsg(`Se cargaron ${missing.length} productos de tu Excel de costos.`); }}>
          Cargar mis {missing.length} productos
        </Button>
      )}
      <label className="relative inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 focus-within:outline focus-within:outline-2 focus-within:outline-ml">
        Importar productos (Excel)
        <input type="file" accept=".xlsx,.xls,.csv" className="absolute h-px w-px opacity-0" onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            const r = await parseProductsFile(f, products);
            await save("products", r.products);
            setMsg(`Listo: ${r.created} productos nuevos y ${r.updated} actualizados.`);
          } catch (err) {
            setMsg(err instanceof Error ? err.message : String(err));
          }
        }} />
      </label>
      {msg && <span role="status" className="basis-full text-right text-sm text-good">{msg}</span>}
    </>
  );
}

export default function Productos() {
  const { products, expenses, params } = useData();
  const [tab, setTab] = useState<Tab>("margen");
  const [editing, setEditing] = useState<Product | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const tabs: { v: Tab; label: string }[] = [
    { v: "margen", label: "Margen ML" },
    { v: "costos", label: "Costos" },
    { v: "gastos", label: "Gastos fijos" },
    { v: "parametros", label: "Parámetros" },
  ];
  return (
    <>
      <PageHeader kicker="Planilla viva · se guarda sola" title="Productos y costos">
        <ImportProducts />
        <Button variant="ghost" onClick={() => exportWorkbook(products, expenses.filter((e) => !e.cierre && !e.date), params)}>Exportar a Excel</Button>
        <Button onClick={() => setEditing(blankProduct())}>+ Nuevo producto</Button>
      </PageHeader>

      {editing && <ProductEditor key={editing.id} product={editing} onClose={() => setEditing(null)} />}

      <section aria-label="Planilla" className="rounded-2xl border border-slate-200 bg-white flex flex-col min-w-0">
        <div role="tablist" aria-label="Hojas" className="flex flex-wrap items-center gap-1 border-b border-slate-200 px-3 pt-2">
          {tabs.map((t) => (
            <button key={t.v} type="button" role="tab" aria-selected={tab === t.v} onClick={() => setTab(t.v)} className={`min-h-11 border-b-[3px] px-4 text-sm font-semibold ${tab === t.v ? "border-brand text-ink" : "border-transparent text-slate-600"}`}>
              {t.label}
            </button>
          ))}
          {(tab === "margen" || tab === "costos") && (
            <label className="ml-auto flex items-center gap-2 px-2 text-[13px] text-slate-600">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />Ver dados de baja
            </label>
          )}
        </div>
        <div className="overflow-x-auto p-3">
          {tab === "margen" && <MargenTable onEdit={setEditing} showInactive={showInactive} />}
          {tab === "costos" && <CostosTable onEdit={setEditing} showInactive={showInactive} />}
          {tab === "gastos" && <Gastos />}
          {tab === "parametros" && <Parametros />}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
          <span className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded border border-amber-300 bg-yellow-100" />Amarillo = lo cargás vos</span>
          <span>El resto se calcula solo, igual que en tu Excel. Tocá el nombre de un producto para ver y editar sus insumos.</span>
          <span className="font-semibold text-bad">Rojo = margen menor a 30 %</span>
        </div>
      </section>
    </>
  );
}
