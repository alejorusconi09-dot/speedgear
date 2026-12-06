"use client";

import { useState } from "react";
import { Card, Empty } from "./ui";
import { mlResult, money, pct, productCost, saleNet } from "@/lib/calc";
import type { Params, Product, Sale } from "@/lib/types";

type Row = { key: string; name: string; sales: number; units: number; total: number; net: number; share: number; fixedShare: number; estUnit: number | null };

/**
 * Lo que de verdad te quedó por producto en el período, con lo que ML te depositó en cada venta
 * y la factura de ML (publicidad, IIBB…) repartida según lo vendido en ML.
 */
export function RealByProduct({ sales, products, params, invoices, fixed = 0 }: { sales: Sale[]; products: Product[]; params: Params; invoices: number; fixed?: number }) {
  const [all, setAll] = useState(false);
  const valid = sales.filter((s) => s.total > 0);
  const allTotal = valid.reduce((a, s) => a + s.total, 0);
  const mlTotal = valid.filter((s) => s.channel === "ml").reduce((a, s) => a + s.total, 0);
  const byId = new Map(products.map((p) => [p.id, p]));
  const map = new Map<string, Row>();
  for (const s of valid) {
    const key = s.productId ?? `n:${s.productName}`;
    const p = s.productId ? byId.get(s.productId) : undefined;
    let r = map.get(key);
    if (!r) {
      let estUnit: number | null = null;
      if (p?.price) {
        const m = mlResult(p.price, productCost(p, params).total, params, { cuotas: p.offersCuotas, freeShipping: p.freeShipping });
        estUnit = m.net / (p.units || 1);
      }
      r = { key, name: p?.name ?? s.productName, sales: 0, units: 0, total: 0, net: 0, share: 0, fixedShare: 0, estUnit };
      map.set(key, r);
    }
    const units = s.qty * (p?.units || 1);
    r.sales += 1;
    r.units += units;
    r.total += s.total;
    r.net += saleNet(s);
    if (s.channel === "ml" && mlTotal) r.share += (invoices * s.total) / mlTotal;
    if (allTotal) r.fixedShare += (fixed * s.total) / allTotal;
  }
  const rows = [...map.values()].sort((a, b) => b.net - b.share - b.fixedShare - (a.net - a.share - a.fixedShare));
  const loadPct = allTotal ? (invoices + fixed) / allTotal : 0;
  const shown = all ? rows : rows.slice(0, 10);
  const missingCost = valid.filter((s) => !s.cost).length;

  return (
    <Card title="Lo que te quedó de verdad por producto" className="xl:col-span-2">
      {loadPct > 0 && (
        <p className="rounded-lg bg-slate-50 p-3 text-sm num">
          La factura de ML ({money(invoices)}) y los gastos fijos ({money(fixed)}) se llevan <strong>{pct(loadPct)}</strong> de cada peso que vendés: por cada $10.000 vendidos, unos <strong>{money(loadPct * 10000)}</strong>.
        </p>
      )}
      {rows.length === 0 ? (
        <Empty>No hay ventas en este período.</Empty>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-600">
                  <th className="px-1.5 py-2 font-medium">Producto</th>
                  <th className="px-1.5 py-2 text-right font-medium">Ventas</th>
                  <th className="px-1.5 py-2 text-right font-medium">Cuadros / unid.</th>
                  <th className="px-1.5 py-2 text-right font-medium">Vendido</th>
                  <th className="px-1.5 py-2 text-right font-medium">Te quedó en la venta</th>
                  <th className="px-1.5 py-2 text-right font-medium">Parte de la factura</th>
                  <th className="px-1.5 py-2 text-right font-medium">Parte de gastos fijos</th>
                  <th className="px-1.5 py-2 text-right font-medium">Te quedó final</th>
                  <th className="px-1.5 py-2 text-right font-medium">Por unidad</th>
                  <th className="px-1.5 py-2 text-right font-medium">Estimado planilla</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const fin = r.net - r.share - r.fixedShare;
                  const unit = r.units ? fin / r.units : 0;
                  return (
                    <tr key={r.key} className="border-b border-slate-100">
                      <td className="px-1.5 py-2">{r.name}</td>
                      <td className="num px-1.5 py-2 text-right">{r.sales}</td>
                      <td className="num px-1.5 py-2 text-right">{r.units}</td>
                      <td className="num px-1.5 py-2 text-right">{money(r.total)}</td>
                      <td className="num px-1.5 py-2 text-right">{money(r.net)}</td>
                      <td className="num px-1.5 py-2 text-right text-slate-500">{r.share ? `−${money(r.share)}` : "—"}</td>
                      <td className="num px-1.5 py-2 text-right text-slate-500">{r.fixedShare ? `−${money(r.fixedShare)}` : "—"}</td>
                      <td className={`num whitespace-nowrap px-1.5 py-2 text-right font-semibold ${fin < 0 ? "text-bad" : ""}`}>
                        {money(fin)} <span className="font-normal text-slate-500">{r.total ? pct(fin / r.total, 0) : ""}</span>
                      </td>
                      <td className="num px-1.5 py-2 text-right font-semibold">{money(unit)}</td>
                      <td className="num px-1.5 py-2 text-right text-slate-500">
                        {r.estUnit == null ? "—" : (
                          <>
                            {money(r.estUnit)}
                            {unit < r.estUnit * 0.9 && <span className="ml-1 text-bad" title="Te quedó más de un 10 % menos de lo estimado">▼</span>}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length > 10 && (
            <button type="button" className="self-start text-sm font-semibold text-brand-ink hover:underline" onClick={() => setAll((x) => !x)}>
              {all ? "Ver menos" : `Ver los ${rows.length} productos`}
            </button>
          )}
          <p className="text-[12px] text-slate-500">
            &quot;Te quedó en la venta&quot; usa lo que ML te depositó de verdad (con impuestos de la provincia y cupones) menos el costo del producto.
            {invoices ? ` La factura de ML del período (${money(invoices)}) se reparte según lo que vendió cada producto en ML.` : " Cuando cargues la factura de ML del período, se reparte acá entre los productos."}
            {fixed ? ` Los gastos fijos (${money(fixed)}) se reparten según lo que vendió cada producto (ML y por fuera).` : ""}{" "}&quot;Estimado planilla&quot; es lo que calcula la planilla por unidad, para comparar (▼ = te quedó bastante menos).
            {missingCost > 0 && ` Ojo: ${missingCost} ventas no tienen costo cargado y salen con más ganancia de la real.`}
          </p>
        </>
      )}
    </Card>
  );
}
