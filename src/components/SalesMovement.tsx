"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Empty, Segmented } from "./ui";
import { formatDate, money, monthLabel, today } from "@/lib/calc";
import { addDays, rangeOf, weekStart } from "@/lib/periods";
import type { Sale } from "@/lib/types";

type Group = "dia" | "semana" | "mes";
const COLOR = "#2563EB";

const RANGES = [
  { value: "d:7", label: "7 días" },
  { value: "d:14", label: "2 semanas" },
  { value: "d:30", label: "30 días" },
  { value: "cierre", label: "Cierre" },
  { value: "d:90", label: "3 meses" },
  { value: "d:365", label: "1 año" },
];

const keyOf = (date: string, g: Group) => (g === "dia" ? date : g === "semana" ? weekStart(date) : date.slice(0, 7));
const labelOf = (k: string, g: Group) => (g === "mes" ? monthLabel(k) : g === "semana" ? `Sem. ${formatDate(k).slice(0, 5)}` : formatDate(k).slice(0, 5));
const productKey = (s: Sale) => s.productId ?? `n:${s.productName}`;

/** Movimiento de ventas: unidades por día, semana o mes, de todos los productos o de uno. */
export function SalesMovement({ sales }: { sales: Sale[] }) {
  const [range, setRange] = useState("d:30");
  const [group, setGroup] = useState<Group>("dia");
  const [product, setProduct] = useState("");
  const [all, setAll] = useState(false);
  const valid = useMemo(() => sales.filter((s) => s.total > 0), [sales]);
  const r = rangeOf(range)!;
  const days = Math.round((Date.parse(r.to) - Date.parse(r.from)) / 864e5) + 1;
  // Período anterior del mismo largo, para comparar.
  const prev = { from: addDays(r.from, -days), to: addDays(r.from, -1) };

  const inR = valid.filter((s) => s.date >= r.from && s.date <= r.to);
  const ranking = useMemo(() => {
    const m = new Map<string, { key: string; name: string; units: number; sales: number; total: number; prev: number }>();
    for (const s of valid) {
      const cur = s.date >= r.from && s.date <= r.to;
      const old = s.date >= prev.from && s.date <= prev.to;
      if (!cur && !old) continue;
      const k = productKey(s);
      const row = m.get(k) ?? { key: k, name: s.productName, units: 0, sales: 0, total: 0, prev: 0 };
      if (cur) {
        row.units += s.qty;
        row.sales += 1;
        row.total += s.total;
      } else row.prev += s.qty;
      m.set(k, row);
    }
    return [...m.values()].filter((x) => x.units > 0).sort((a, b) => b.units - a.units);
  }, [valid, r.from, r.to, prev.from, prev.to]);

  const selected = product && ranking.some((x) => x.key === product) ? product : "";
  const series = inR.filter((s) => !selected || productKey(s) === selected);
  const buckets = new Map<string, { units: number; total: number }>();
  // Todos los días/semanas/meses del rango, aunque no tengan ventas.
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) buckets.set(keyOf(d, group), { units: 0, total: 0 });
  for (const s of series) {
    const b = buckets.get(keyOf(s.date, group));
    if (b) {
      b.units += s.qty;
      b.total += s.total;
    }
  }
  const data = [...buckets].map(([k, v]) => ({ key: k, label: labelOf(k, group), ...v }));
  const totalUnits = data.reduce((a, d) => a + d.units, 0);
  const best = data.reduce((a, d) => (d.units > a.units ? d : a), { label: "—", units: 0, key: "", total: 0 });
  const selName = ranking.find((x) => x.key === selected)?.name;

  return (
    <Card title="Movimiento de ventas por producto">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Rango" value={range} onChange={setRange} options={RANGES} />
        <Segmented
          label="Agrupar por"
          value={group}
          onChange={setGroup}
          options={[
            { value: "dia", label: "Día" },
            { value: "semana", label: "Semana" },
            { value: "mes", label: "Mes" },
          ]}
        />
        <select className="fld !w-auto max-w-[280px]" aria-label="Producto" value={selected} onChange={(e) => setProduct(e.target.value)}>
          <option value="">Todos los productos</option>
          {ranking.map((x) => (
            <option key={x.key} value={x.key}>
              {x.name} ({x.units})
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm num">
        <span>
          {selName ?? "Todos los productos"}: <strong>{totalUnits} unidades</strong> del {formatDate(r.from)} al {formatDate(r.to)}
        </span>
        <span className="text-slate-600">
          Promedio: {(totalUnits / Math.max(1, data.length)).toFixed(1).replace(".", ",")} por {group === "dia" ? "día" : group}
        </span>
        {best.units > 0 && (
          <span className="text-slate-600">
            Mejor {group === "dia" ? "día" : group}: {best.label} ({best.units})
          </span>
        )}
      </div>

      {totalUnits === 0 ? (
        <Empty>No hay ventas en este rango.</Empty>
      ) : (
        <div className="h-64" role="img" aria-label={`Unidades vendidas por ${group}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, left: -16, bottom: 0 }} barCategoryGap={data.length > 40 ? "10%" : "25%"}>
              <CartesianGrid vertical={false} stroke="#E2E8F0" />
              <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#CBD5E1" }} tick={{ fontSize: 11, fill: "#475569" }} interval="preserveStartEnd" minTickGap={12} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#475569" }} />
              <Tooltip
                cursor={{ fill: "#F1F5F9" }}
                formatter={(v, _n, item) => [`${v} unidades · ${money((item.payload as { total: number }).total)}`, selName ?? "Todos"]}
              />
              <Bar dataKey="units" fill={COLOR} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {ranking.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-600">
                <th className="px-1.5 py-2 font-medium">Producto</th>
                <th className="px-1.5 py-2 text-right font-medium">Unidades</th>
                <th className="px-1.5 py-2 text-right font-medium">Ventas</th>
                <th className="px-1.5 py-2 text-right font-medium">Vendido</th>
                <th className="px-1.5 py-2 text-right font-medium" title={`Contra el período anterior del mismo largo (${formatDate(prev.from)} al ${formatDate(prev.to)})`}>
                  Vs. período anterior
                </th>
                <th className="px-1.5 py-2"><span className="sr-only">Ver gráfico</span></th>
              </tr>
            </thead>
            <tbody>
              {(all ? ranking : ranking.slice(0, 10)).map((x) => {
                const ch = x.prev ? (x.units - x.prev) / x.prev : null;
                return (
                  <tr key={x.key} className={`border-b border-slate-100 ${x.key === selected ? "bg-blue-50" : ""}`}>
                    <td className="px-1.5 py-2">{x.name}</td>
                    <td className="num px-1.5 py-2 text-right font-semibold">{x.units}</td>
                    <td className="num px-1.5 py-2 text-right">{x.sales}</td>
                    <td className="num px-1.5 py-2 text-right">{money(x.total)}</td>
                    <td className={`num whitespace-nowrap px-1.5 py-2 text-right ${ch == null ? "text-slate-500" : ch >= 0 ? "text-good" : "text-bad"}`}>
                      {ch == null ? "nuevo" : `${ch >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(ch * 100))} % (antes ${x.prev})`}
                    </td>
                    <td className="px-1.5 py-2 text-right">
                      <button type="button" className="min-h-9 whitespace-nowrap px-2 font-semibold text-brand-ink hover:underline" onClick={() => setProduct(x.key === selected ? "" : x.key)}>
                        {x.key === selected ? "Ver todos" : "Ver gráfico"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {ranking.length > 10 && (
            <button type="button" className="mt-2 text-sm font-semibold text-brand-ink hover:underline" onClick={() => setAll((v) => !v)}>
              {all ? "Ver menos" : `Ver los ${ranking.length} productos`}
            </button>
          )}
        </div>
      )}
      <p className="text-[12px] text-slate-500">Las ventas canceladas no se cuentan. &quot;Vs. período anterior&quot; compara con los {days} días anteriores ({formatDate(prev.from)} al {formatDate(prev.to)}). Hoy es {formatDate(today())}.</p>
    </Card>
  );
}
