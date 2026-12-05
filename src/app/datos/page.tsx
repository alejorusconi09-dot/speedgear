"use client";

import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { Button, Card, PageHeader } from "@/components/ui";
import { formatDate, money, newId, today } from "@/lib/calc";
import { mlIds, parseMlSalesFile, type ParseResult } from "@/lib/excel";
import type { Product } from "@/lib/types";

function Importer() {
  const { products, params, sales, save } = useData();
  const [result, setResult] = useState<(ParseResult & { filename: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);

  const onFile = async (f?: File, prods: Product[] = products) => {
    if (!f) return;
    setFile(f);
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      setResult({ ...(await parseMlSalesFile(f, prods, params, sales)), filename: f.name });
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const toAdd = result?.rows.filter((r) => !r.cancelled && !r.duplicate) ?? [];
  const cancelled = result?.rows.filter((r) => r.cancelled).length ?? 0;
  const dup = result?.rows.filter((r) => r.duplicate && !r.cancelled).length ?? 0;
  const unmatched = toAdd.filter((r) => !r.matched).length;
  const unmatchedItems = [...new Map(toAdd.filter((r) => !r.matched).map((r) => [r.mlItemId || r.productName, r])).values()];

  const link = async (itemId: string, productId: string, title: string) => {
    if (productId === "__new") {
      const np: Product = {
        id: newId(), name: title || itemId, kind: "otro", units: 1, frameUsd: 0, frameArs: 0, grams: 0, items: [],
        fixedCost: null, price: null, directPrice: null, mlItemId: itemId, offersCuotas: false, freeShipping: true,
        active: false, note: "Producto que ya no se vende, creado al cargar ventas. Cargale el costo.",
      };
      await save("products", [np]);
      await onFile(file ?? undefined, [...products, np]);
      return;
    }
    const p = products.find((x) => x.id === productId);
    if (!p || !itemId) return;
    const updated = { ...p, mlItemId: [...mlIds(p.mlItemId), itemId].join(", ") };
    await save("products", [updated]);
    await onFile(file ?? undefined, products.map((x) => (x.id === p.id ? updated : x)));
  };

  const confirm = async () => {
    if (!result) return;
    setBusy(true);
    const clean = toAdd.map(({ matched: _m, cancelled: _c, duplicate: _d, ...s }) => s);
    await save("sales", clean);
    await save("imports", [{ id: newId(), filename: result.filename, kind: result.kind, rows: result.rows.length, added: clean.length, skipped: result.rows.length - clean.length, date: today() }]);
    setDone(`Listo: se agregaron ${clean.length} ventas.`);
    setResult(null);
    setBusy(false);
  };

  return (
    <Card title="Cargar Excel de MercadoLibre">
      <label
        className="relative flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-orange-300 bg-orange-50 px-4 py-7 text-center focus-within:outline focus-within:outline-2 focus-within:outline-ml"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFile(e.dataTransfer.files[0]);
        }}
      >
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#C2410C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>
        <span className="text-[15px] font-semibold">{busy ? "Leyendo…" : "Arrastrá el archivo o tocá para elegirlo"}</span>
        <span className="text-[13px] text-slate-600">Reporte de Ventas de MercadoLibre (.xlsx o .csv)</span>
        <input type="file" accept=".xlsx,.xls,.csv" className="absolute h-px w-px opacity-0" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <p className="text-[13px] text-slate-600">
        En MercadoLibre: <strong>Ventas → Exportar → Excel</strong>. La app busca las columnas, une cada venta con tu producto por el número de publicación (MLA…) y saltea las ventas que ya estaban cargadas.
      </p>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-bad">{error}</p>}
      {done && <p className="rounded-lg bg-green-50 p-3 text-sm text-good">{done}</p>}
      {result && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <span><strong>{result.filename}</strong> · hoja “{result.sheet}”</span>
            <span><strong>{toAdd.length}</strong> ventas nuevas</span>
            {dup > 0 && <span className="text-slate-600">{dup} ya cargadas</span>}
            {cancelled > 0 && <span className="text-slate-600">{cancelled} canceladas o devueltas (no se suman)</span>}
            {unmatched > 0 && <span className="text-bad">{unmatched} sin producto asociado (costo $0: cargá el MLA en el producto)</span>}
          </div>
          {unmatchedItems.length > 0 && (
            <div className="flex flex-col gap-2 rounded-lg bg-red-50 p-3">
              <span className="text-sm font-semibold text-bad">Publicaciones sin producto: elegí a cuál corresponde cada una (se recuerda para la próxima)</span>
              {unmatchedItems.map((r) => (
                <label key={r.mlItemId || r.productName} className="grid gap-2 text-[13px] sm:grid-cols-[minmax(0,1fr)_260px] sm:items-center">
                  <span><strong>{r.mlItemId}</strong> · {r.productName}</span>
                  <select className="fld" defaultValue="" onChange={(e) => link(r.mlItemId ?? "", e.target.value, r.productName)} disabled={!r.mlItemId}>
                    <option value="" disabled>Elegir producto…</option>
                    <option value="__new">+ Es un producto que ya no vendo (crearlo)</option>
                    {products.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    {products.some((p) => !p.active) && (
                      <optgroup label="Dados de baja">
                        {products.filter((p) => !p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </optgroup>
                    )}
                  </select>
                </label>
              ))}
            </div>
          )}
          {result.missing.length > 0 && <p className="text-xs text-slate-500">No encontré algunas columnas ({result.missing.join(", ")}); esos valores quedan en $0.</p>}
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-200 text-left text-slate-600">
                  <th className="px-1.5 py-2 font-medium">Fecha</th><th className="px-1.5 py-2 font-medium">Producto</th>
                  <th className="px-1.5 py-2 text-right font-medium">Unid.</th><th className="px-1.5 py-2 text-right font-medium">Ingreso</th>
                  <th className="px-1.5 py-2 font-medium">Provincia</th><th className="px-1.5 py-2 text-right font-medium">Cargos e impuestos</th><th className="px-1.5 py-2 text-right font-medium">Envío</th><th className="px-1.5 py-2 text-right font-medium">Depositado</th><th className="px-1.5 py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.slice(0, 200).map((r) => (
                  <tr key={r.id} className={`border-b border-slate-100 ${r.cancelled || r.duplicate ? "opacity-40" : ""}`}>
                    <td className="num px-1.5 py-1.5">{formatDate(r.date)}</td>
                    <td className={`px-1.5 py-1.5 ${r.matched ? "" : "text-bad"}`}>{r.productName}</td>
                    <td className="num px-1.5 py-1.5 text-right">{r.qty}</td>
                    <td className="num px-1.5 py-1.5 text-right">{money(r.total)}</td>
                    <td className="px-1.5 py-1.5">{r.province}</td>
                    <td className="num px-1.5 py-1.5 text-right" title={`Impuestos: ${money(r.taxes ?? 0)} · Bonificaciones: ${money(r.bonus ?? 0)}`}>{money(r.mlFees)}</td>
                    <td className="num px-1.5 py-1.5 text-right">{money(r.shipping)}</td>
                    <td className="num px-1.5 py-1.5 text-right font-semibold">{money(r.total - r.mlFees - r.shipping)}</td>
                    <td className="px-1.5 py-1.5 text-slate-600">{r.duplicate ? "Ya cargada" : r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setResult(null)}>Cancelar</Button>
            <Button variant="dark" disabled={busy || toAdd.length === 0} onClick={confirm}>Agregar {toAdd.length} ventas</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export default function Datos() {
  const { imports, mode, sales } = useData();
  return (
    <>
      <PageHeader kicker="De dónde salen los números" title="Datos y MercadoLibre" />
      <div className="grid gap-4 xl:grid-cols-2 items-start">
        <Importer />
        <div className="flex flex-col gap-4">
          <Card title="Conexión en tiempo real con MercadoLibre" action={<span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">Próximamente</span>}>
            <p className="text-sm text-slate-700">
              Cuando la app esté publicada, vas a poder conectar tu cuenta: cada venta nueva entra sola con la comisión y el envío reales, y se suman las visitas de cada publicación.
            </p>
            <Button variant="dark" disabled>Conectar con MercadoLibre</Button>
          </Card>
          <Card title="Archivos cargados">
            {imports.length === 0 ? (
              <span className="text-sm text-slate-500">Todavía no cargaste ningún archivo.</span>
            ) : (
              imports.map((f) => (
                <div key={f.id} className="flex items-center gap-3 border-t border-slate-100 py-2 text-[13px] first:border-0">
                  <span className="flex min-w-0 flex-1 flex-col"><strong className="truncate">{f.filename}</strong><span className="text-slate-600">{f.added} ventas agregadas · {f.skipped} salteadas</span></span>
                  <span className="num text-slate-600">{formatDate(f.date)}</span>
                </div>
              ))
            )}
          </Card>
          <Card title="Dónde se guardan tus datos">
            <p className="text-sm text-slate-700">
              {mode === "supabase"
                ? "En tu base de datos de Supabase, con tu usuario. Podés entrar desde cualquier PC o celular."
                : "En este navegador (modo de prueba). Al publicar la app se pasan a la nube."}{" "}
              Hay {sales.length} ventas guardadas.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
