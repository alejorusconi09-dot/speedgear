"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useData } from "@/components/DataProvider";
import { Imprevistos } from "@/components/Imprevistos";
import { RealByProduct } from "@/components/RealByProduct";
import { Card, ChannelBadge, Empty, Kpi, PageHeader, Segmented } from "@/components/ui";
import { businessExpenses, hourCost, byMonth, cierreAds, cierreExpenses, unexpectedIn, unexpectedReserve, formatDate, mlResult, money, pct, periodRange, productCost, saleNet, summarize, type Period } from "@/lib/calc";

const ML = "#2563EB";
const FUERA = "#EA580C";

const short = (n: number) => (Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1).replace(".", ",")} M` : `$${Math.round(n / 1000)} k`);

export default function Panel() {
  const { sales, products, expenses, params, ready } = useData();
  const [period, setPeriodRaw] = useState<Period>("cierre");
  // Cuántos cierres/meses hacia atrás (0 = el actual).
  const [back, setBack] = useState(0);
  const setPeriod = (p: Period) => {
    setPeriodRaw(p);
    setBack(0);
  };
  const steppable = period === "cierre" || period === "mes";
  const now = new Date();
  const ref = steppable ? new Date(now.getFullYear(), now.getMonth() - back, Math.min(now.getDate(), 28)) : now;
  const range = periodRange(period, ref);
  const inRange = useMemo(() => sales.filter((s) => s.date >= range.from && s.date <= range.to), [sales, range.from, range.to]);
  const sum = summarize(inRange);
  const fixed = businessExpenses(expenses);
  const fixedForPeriod = fixed * (range.months || Math.max(1, new Set(sales.map((s) => s.date.slice(0, 7))).size));
  const invoices = cierreExpenses(expenses, range.from, range.to);
  const nMonths = range.months || Math.max(1, new Set(sales.map((s) => s.date.slice(0, 7))).size);
  const unexpected = unexpectedIn(expenses, range.from, range.to).reduce((a, e) => a + e.amount, 0);
  const overReserve = Math.max(0, unexpected - unexpectedReserve(expenses) * nMonths);
  const profit = sum.net - fixedForPeriod - invoices - overReserve;
  // Impresión 3D: horas (ventas 3D a pedido + productos con horas cargadas) y luz.
  const byId = new Map(products.map((p) => [p.id, p]));
  const printHours = inRange.reduce((a, s) => a + (s.hours ?? 0) + (s.productId ? (byId.get(s.productId)?.printHours ?? 0) * s.qty : 0), 0);
  const printSales = inRange.filter((s) => s.hours || (s.productId && byId.get(s.productId)?.printHours)).length;
  const lightCost = printHours * hourCost(params);
  const ads = cierreAds(expenses, range.from, range.to);
  const mlSales = summarize(inRange.filter((s) => s.channel === "ml")).total;

  // Objetivo mensual: siempre con el cierre actual (8 al 7), sin importar el período elegido arriba.
  const cierre = periodRange("cierre");
  const monthSales = summarize(sales.filter((s) => s.date >= cierre.from && s.date <= cierre.to));
  const contribution = monthSales.total ? monthSales.net / monthSales.total : (2018960.97 + 420000) / 8488702.86;
  const cierreInvoice = cierreExpenses(expenses, cierre.from, cierre.from);
  const needed = contribution > 0 ? (fixed + cierreInvoice + params.objetivo) / contribution : 0;
  const breakeven = contribution > 0 ? (fixed + cierreInvoice) / contribution : 0;
  const progress = needed ? Math.min(1, monthSales.total / needed) : 0;

  const months = byMonth(sales, 12);
  const productRows = products
    .filter((p) => p.active && p.price)
    .map((p) => {
      const r = mlResult(p.price!, productCost(p, params).total, params, { cuotas: p.offersCuotas, freeShipping: p.freeShipping });
      return { name: p.name, net: r.net, margin: r.margin };
    })
    .sort((a, b) => b.net - a.net);
  const maxNet = Math.max(1, ...productRows.map((r) => r.net));
  const ml = summarize(inRange.filter((s) => s.channel === "ml"));
  const fuera = summarize(inRange.filter((s) => s.channel === "fuera"));

  return (
    <>
      <PageHeader kicker={period === "todo" ? "Todo el historial" : `${formatDate(range.from)} al ${formatDate(range.to)}`} title="Panel general">
        <Segmented
          label="Período"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "cierre", label: "Cierre (8 al 7)" },
            { value: "mes", label: "Mes" },
            { value: "trimestre", label: "Trimestre" },
            { value: "anio", label: "Año" },
            { value: "todo", label: "Todo" },
          ]}
        />
      </PageHeader>

      {steppable && (
        <nav aria-label="Elegir período" className="-mt-2 flex items-center gap-2 text-sm">
          <button type="button" className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 font-semibold hover:bg-slate-50" onClick={() => setBack((b) => b + 1)}>
            ‹ {period === "cierre" ? "Cierre anterior" : "Mes anterior"}
          </button>
          <span className="num px-2 font-semibold">
            {formatDate(range.from)} al {formatDate(range.to)}
            {back === 0 && <span className="ml-1.5 font-normal text-slate-500">(actual)</span>}
          </span>
          <button type="button" disabled={back === 0} className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 font-semibold hover:bg-slate-50 disabled:opacity-40" onClick={() => setBack((b) => Math.max(0, b - 1))}>
            Siguiente ›
          </button>
        </nav>
      )}

      <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label="Ventas brutas" value={money(sum.total)} hint={`${sum.count} ventas · ${sum.units} unidades`} />
        <Kpi label="Ganancia del negocio" hideKey="speedgear-hide-profit" value={money(profit)} tone={profit >= 0 ? "good" : "bad"} hint={`Después de gastos fijos (${money(fixedForPeriod)})${invoices ? ` y factura ML (${money(invoices)})` : period === "cierre" ? " · falta cargar la factura ML" : ""}${overReserve ? ` · imprevistos de más ${money(overReserve)}` : ""}`} />
        <Kpi label="Margen de contribución" value={sum.total ? pct(sum.margin) : "—"} hint="Tras costos, ML, envíos y publicidad" />
        <Kpi label="Cargos de ML y envíos" value={money(sum.fees + sum.shipping)} hint={sum.total ? pct((sum.fees + sum.shipping) / sum.total) + " de lo vendido" : undefined} />
      </section>

      {ads > 0 && (
        <section aria-label="Publicidad" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Kpi label="Publicidad (Mercado Ads)" value={money(ads)} hint="Según la factura de ML del período" />
          <Kpi label="TACoS" value={mlSales ? pct(ads / mlSales) : "—"} hint="Publicidad ÷ todo lo vendido en ML" />
          <Kpi label="Publicidad por venta ML" value={money(ads / Math.max(1, inRange.filter((s) => s.channel === "ml").length))} hint="Promedio por cada venta de ML" />
          <Kpi label="Ganancia sin publicidad" value={money(profit + ads)} hint="Lo que te hubiera quedado sin Ads (si vendías igual)" />
        </section>
      )}

      <section aria-label="Impresión 3D" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label="Horas de impresión" value={`${printHours.toLocaleString("es-AR", { maximumFractionDigits: 1 })} h`} hint={printSales ? `${printSales} ${printSales === 1 ? "venta" : "ventas"} con impresión 3D` : "Cargá las horas en las ventas 3D o en cada producto impreso"} />
        <Kpi label="Gasto de luz de la impresora" value={money(lightCost)} hint={`${money(hourCost(params))} por hora · ${params.printerW ?? 95} W a ${money(params.kwh ?? 340)} el kWh`} />
      </section>

      <section aria-label="Objetivo del mes" className="rounded-2xl bg-ink p-5 text-white flex flex-col gap-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">Objetivo: {money(params.objetivo)} netos por mes</h2>
          <span className="num text-sm text-slate-300">
            En este cierre ({formatDate(cierre.from)} al {formatDate(cierre.to)}) vendiste {money(monthSales.total)} de {money(needed)} necesarios
          </span>
        </div>
        <div className="relative h-3.5 rounded-full bg-slate-700" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Avance hacia el objetivo">
          <div className="h-3.5 rounded-full bg-fuera" style={{ width: `${progress * 100}%` }} />
          {needed > 0 && <div title="Punto de equilibrio" className="absolute -top-1.5 h-[26px] w-0.5 bg-white" style={{ left: `${Math.min(100, (breakeven / needed) * 100)}%` }} />}
        </div>
        <div className="flex flex-wrap gap-5 text-[13px] text-slate-300">
          <span className="num"><strong className="text-white">{Math.round(progress * 100)} %</strong> del objetivo</span>
          <span className="num">Punto de equilibrio (línea blanca): <strong className="text-white">{money(breakeven)}</strong> en ventas</span>
          <span className="num">Margen usado: <strong className="text-white">{pct(contribution)}</strong>{monthSales.total ? "" : " (último cierre)"}</span>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card
          title="Ventas por mes"
          action={
            <div className="flex gap-3.5 text-xs text-slate-700">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: ML }} />MercadoLibre</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: FUERA }} />Por fuera</span>
            </div>
          }
        >
          {ready && months.length === 0 ? (
            <Empty href="/datos" cta="Cargar un Excel de MercadoLibre">Todavía no hay ventas cargadas.</Empty>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={months} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barCategoryGap="25%">
                  <CartesianGrid vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#CBD5E1" }} tick={{ fontSize: 12, fill: "#475569" }} />
                  <YAxis tickFormatter={short} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#475569" }} width={56} />
                  <Tooltip formatter={(v, n) => [money(Number(v)), n === "ml" ? "MercadoLibre" : "Por fuera"]} cursor={{ fill: "#F1F5F9" }} />
                  <Bar dataKey="ml" stackId="a" fill={ML} stroke="#fff" strokeWidth={1} />
                  <Bar dataKey="fuera" stackId="a" fill={FUERA} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Te queda por venta en ML" action={<Link href="/productos" className="text-[13px] font-medium text-brand-ink hover:underline">Ver planilla</Link>}>
          <div className="flex flex-col gap-2">
            {productRows.slice(0, 10).map((r) => (
              <div key={r.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto] items-center gap-2.5 text-[13px]" title={`${r.name}: ${money(r.net)} (${pct(r.margin)})`}>
                <span className="truncate">{r.name}</span>
                <div className="h-2.5 rounded bg-slate-100">
                  <div className="h-2.5 rounded" style={{ width: `${Math.max(0, (r.net / maxNet) * 100)}%`, background: ML }} />
                </div>
                <span className="num w-[110px] text-right font-semibold">
                  {money(r.net)} <span className={`font-normal ${r.margin < 0.3 ? "text-bad" : "text-slate-600"}`}>{pct(r.margin, 0)}</span>
                </span>
              </div>
            ))}
          </div>
          <span className="text-xs text-slate-500">
            Precio − costo − comisión {pct(params.comision, 0)} − cuotas {pct(params.cuotas, 0)} − envío {money(params.envio)}. Antes de publicidad y gastos fijos.
          </span>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="MercadoLibre vs. por fuera">
          {sum.total ? (
            <>
              <div className="flex h-4 gap-0.5 overflow-hidden rounded-lg">
                <div style={{ flex: ml.total, background: ML }} />
                <div style={{ flex: fuera.total, background: FUERA }} />
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                {[
                  { label: "MercadoLibre", s: ml, c: ML },
                  { label: "Por fuera", s: fuera, c: FUERA },
                ].map(({ label, s, c }) => (
                  <div key={label} className="flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 font-semibold"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} />{label} · {pct(sum.total ? s.total / sum.total : 0, 0)}</span>
                    <span className="num">Vendido {money(s.total)}</span>
                    <span className="num">Te quedó {money(s.net)} ({pct(s.margin, 0)})</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <Empty>No hay ventas en este período.</Empty>
          )}
        </Card>

        <Card title="Últimas ventas" action={<Link href="/ventas" className="text-[13px] font-medium text-brand-ink hover:underline">Ver todas</Link>}>
          {sales.length === 0 ? (
            <Empty href="/ventas" cta="Registrar una venta">Todavía no hay ventas.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-[13px]">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="px-1 py-1.5 font-medium">Fecha</th>
                    <th className="px-1 py-1.5 font-medium">Producto</th>
                    <th className="px-1 py-1.5 font-medium">Canal</th>
                    <th className="px-1 py-1.5 text-right font-medium">Te quedó</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.slice(0, 6).map((s) => (
                    <tr key={s.id} className="border-t border-slate-100">
                      <td className="num px-1 py-2 text-slate-600">{formatDate(s.date)}</td>
                      <td className="px-1 py-2">{s.productName}</td>
                      <td className="px-1 py-2"><ChannelBadge channel={s.channel} /></td>
                      <td className="num px-1 py-2 text-right font-semibold">{money(saleNet(s))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <RealByProduct sales={inRange} products={products} params={params} invoices={invoices} fixed={fixedForPeriod} />

        <Imprevistos from={range.from} to={range.to} months={nMonths} title={period === "todo" ? "Gastos imprevistos" : `Gastos imprevistos (${formatDate(range.from)} al ${formatDate(range.to)})`} />
      </div>
    </>
  );
}
