"use client";

import { useMemo, useState } from "react";
import { useData } from "@/components/DataProvider";
import {
  Button,
  Card,
  ChannelBadge,
  Empty,
  PageHeader,
  Segmented,
} from "@/components/ui";
import {
  formatDate,
  gramCost,
  hourCost,
  money,
  newId,
  pct,
  productCost,
  saleNet,
  summarize,
  today,
} from "@/lib/calc";
import type { Channel, Sale } from "@/lib/types";
import { QUICK_RANGES, rangeLabel, rangeOf } from "@/lib/periods";
import { SalesMovement } from "@/components/SalesMovement";

type Filter = "todas" | Channel;

function SaleForm({ initial, onDone }: { initial?: Sale; onDone: () => void }) {
  const { products, params, save } = useData();
  const active = products.filter((p) => p.active);
  const [s, setS] = useState<Sale>(
    initial ?? {
      id: newId(),
      date: today(),
      productId: active[0]?.id ?? null,
      productName: active[0]?.name ?? "",
      channel: "fuera",
      qty: 1,
      total: active[0]?.directPrice ?? active[0]?.price ?? 0,
      cost: active[0] ? productCost(active[0], params).total : 0,
      mlFees: 0,
      shipping: 0,
      ads: 0,
      payment: "Transferencia",
      mlOrderId: null,
      status: "",
      source: "manual",
      note: "",
    },
  );
  const set = (patch: Partial<Sale>) => setS((x) => ({ ...x, ...patch }));
  const [mode, setMode] = useState<"lista" | "3d">(
    initial?.grams != null ? "3d" : "lista",
  );
  const g = gramCost(params);
  const h = hourCost(params);
  const [hoursTxt, setHoursTxt] = useState(
    initial?.hours ? String(initial.hours).replace(".", ",") : "",
  );
  const set3d = (patch: Partial<Sale>) =>
    setS((x) => {
      const y = { ...x, ...patch };
      return {
        ...y,
        cost: Math.round((y.grams ?? 0) * y.qty * g + (y.hours ?? 0) * h),
      };
    });
  const switchMode = (m: "lista" | "3d") => {
    setMode(m);
    if (m === "3d")
      setS((x) => ({
        ...x,
        productId: null,
        productName: "",
        total: 0,
        cost: 0,
        grams: 0,
        hours: 0,
        qty: 1,
      }));
    else {
      setS((x) => ({ ...x, grams: undefined, hours: undefined }));
      if (active[0]) pickProduct(active[0].id);
    }
  };
  const n = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;

  const pickProduct = (id: string) => {
    const p = products.find((x) => x.id === id);
    if (!p) return set({ productId: null });
    const unit = s.channel === "ml" ? p.price : (p.directPrice ?? p.price);
    set({
      productId: p.id,
      productName: p.name,
      cost: productCost(p, params).total * s.qty,
      total: (unit ?? 0) * s.qty,
    });
  };
  const estimateMl = () =>
    set({
      mlFees: Math.round(s.total * params.comision),
      shipping: params.envio,
    });

  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        await save("sales", [s]);
        onDone();
      }}
    >
      <div className="sm:col-span-2 lg:col-span-4">
        <Segmented
          label="Tipo de venta"
          value={mode}
          onChange={switchMode}
          options={[
            { value: "lista", label: "Producto de la lista" },
            { value: "3d", label: "Impresión 3D" },
          ]}
        />
      </div>
      <label className="flex flex-col gap-1.5 text-[13px] font-medium">
        Fecha
        <input
          className="fld"
          type="date"
          required
          value={s.date}
          onChange={(e) => set({ date: e.target.value })}
        />
      </label>
      {mode === "3d" ? (
        <>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium lg:col-span-2">
            Qué imprimiste
            <input
              className="fld"
              required
              placeholder="Ej: llaveros personalizados"
              value={s.productName}
              onChange={(e) => set({ productName: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Canal
            <select
              className="fld"
              value={s.channel}
              onChange={(e) => set({ channel: e.target.value as Channel })}
            >
              <option value="fuera">Por fuera</option>
              <option value="ml">MercadoLibre</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Precio que te pagaron (total)
            <input
              className="fld num"
              inputMode="decimal"
              required
              value={s.total || ""}
              onChange={(e) => set({ total: n(e.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Gramos de filamento por pieza
            <input
              className="fld num"
              inputMode="decimal"
              required
              value={s.grams || ""}
              onChange={(e) => set3d({ grams: n(e.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Cantidad de piezas
            <input
              className="fld"
              type="number"
              min={1}
              value={s.qty}
              onChange={(e) =>
                set3d({ qty: Math.max(1, Number(e.target.value) || 1) })
              }
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Horas de impresión (total)
            <input
              className="fld num"
              inputMode="decimal"
              placeholder="Ej: 6,5"
              value={hoursTxt}
              onChange={(e) => {
                setHoursTxt(e.target.value);
                set3d({ hours: Number(e.target.value.replace(",", ".")) || 0 });
              }}
            />
          </label>
          <label
            className="flex flex-col gap-1.5 text-[13px] font-medium"
            title={`${money(g)} por gramo (rollo ${money(params.rollo)} de ${params.pesoRollo} g + ${Math.round(params.falla * 100)} % de falla)`}
          >
            Costo (filamento + luz)
            <input
              className="fld num"
              inputMode="decimal"
              value={Math.round(s.cost)}
              onChange={(e) => set({ cost: n(e.target.value) })}
            />
            <span className="text-[11px] font-normal text-slate-500 num">
              {s.qty} × {s.grams || 0} g × {money(g)}/g
              {s.hours ? ` + ${s.hours} h × ${money(h)}/h de luz` : ""} · podés
              sumarle otros costos
            </span>
          </label>
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium lg:col-span-2">
            Producto
            <select
              className="fld"
              value={s.productId ?? ""}
              onChange={(e) => pickProduct(e.target.value)}
            >
              {active.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="">Otro (escribir nombre)</option>
            </select>
          </label>
          {!s.productId && (
            <label className="flex flex-col gap-1.5 text-[13px] font-medium">
              Nombre
              <input
                className="fld"
                required
                value={s.productName}
                onChange={(e) => set({ productName: e.target.value })}
              />
            </label>
          )}
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Canal
            <select
              className="fld"
              value={s.channel}
              onChange={(e) => set({ channel: e.target.value as Channel })}
            >
              <option value="fuera">Por fuera</option>
              <option value="ml">MercadoLibre</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Cantidad
            <input
              className="fld"
              type="number"
              min={1}
              value={s.qty}
              onChange={(e) => {
                const qty = Math.max(1, Number(e.target.value) || 1);
                const p = products.find((x) => x.id === s.productId);
                set({
                  qty,
                  cost: p ? productCost(p, params).total * qty : s.cost,
                  total: s.qty ? (s.total / s.qty) * qty : s.total,
                });
              }}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Precio cobrado (total)
            <input
              className="fld num"
              inputMode="decimal"
              value={s.total}
              onChange={(e) => set({ total: n(e.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Costo de productos
            <input
              className="fld num"
              inputMode="decimal"
              value={Math.round(s.cost)}
              onChange={(e) => set({ cost: n(e.target.value) })}
            />
          </label>
        </>
      )}
      {s.channel === "ml" ? (
        <>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Cargos de ML
            <input
              className="fld num"
              inputMode="decimal"
              value={s.mlFees}
              onChange={(e) => set({ mlFees: n(e.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Envío a tu cargo
            <input
              className="fld num"
              inputMode="decimal"
              value={s.shipping}
              onChange={(e) => set({ shipping: n(e.target.value) })}
            />
          </label>
          <Button variant="ghost" onClick={estimateMl}>
            Estimar cargos ML
          </Button>
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Medio de pago
            <select
              className="fld"
              value={s.payment}
              onChange={(e) => set({ payment: e.target.value })}
            >
              {[
                "Efectivo",
                "Transferencia",
                "Mercado Pago",
                "Mayorista",
                "Otro",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            Envío a tu cargo
            <input
              className="fld num"
              inputMode="decimal"
              placeholder="0 si lo paga el cliente"
              value={s.shipping || ""}
              onChange={(e) => set({ shipping: n(e.target.value) })}
            />
          </label>
          <label
            className="flex flex-col gap-1.5 text-[13px] font-medium"
            title="Por ejemplo, lo que te cobra Mercado Pago por un link de pago o con tarjeta"
          >
            Comisión del cobro
            <input
              className="fld num"
              inputMode="decimal"
              placeholder="0 si es efectivo o transferencia"
              value={s.mlFees || ""}
              onChange={(e) => set({ mlFees: n(e.target.value) })}
            />
          </label>
        </>
      )}
      <label className="flex flex-col gap-1.5 text-[13px] font-medium">
        Publicidad
        <input
          className="fld num"
          inputMode="decimal"
          value={s.ads}
          onChange={(e) => set({ ads: n(e.target.value) })}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[13px] font-medium lg:col-span-2">
        Nota
        <input
          className="fld"
          value={s.note}
          onChange={(e) => set({ note: e.target.value })}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3 lg:col-span-4">
        <span className="num text-sm">
          Te queda:{" "}
          <strong className={saleNet(s) >= 0 ? "text-good" : "text-bad"}>
            {money(saleNet(s))}
          </strong>{" "}
          {s.total ? `(${pct(saleNet(s) / s.total)})` : ""}
        </span>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={onDone}>
            Cancelar
          </Button>
          <Button variant="dark" type="submit">
            Guardar venta
          </Button>
        </div>
      </div>
    </form>
  );
}

function ProvinceCard({ sales }: { sales: Sale[] }) {
  if (!sales.length) return null;
  const map = new Map<
    string,
    {
      n: number;
      total: number;
      fees: number;
      taxes: number;
      ship: number;
      net: number;
    }
  >();
  for (const s of sales) {
    const v = map.get(s.province!) ?? {
      n: 0,
      total: 0,
      fees: 0,
      taxes: 0,
      ship: 0,
      net: 0,
    };
    v.n++;
    v.total += s.total;
    v.fees += s.mlFees;
    v.taxes += s.taxes ?? 0;
    v.ship += s.shipping;
    v.net += saleNet(s);
    map.set(s.province!, v);
  }
  const rows = [...map.entries()].sort((a, b) => b[1].total - a[1].total);
  return (
    <Card title="Cuánto te descuenta ML según la provincia">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-600">
              <th className="px-1.5 py-2 font-medium">Provincia</th>
              <th className="px-1.5 py-2 text-right font-medium">Ventas</th>
              <th className="px-1.5 py-2 text-right font-medium">Vendido</th>
              <th className="px-1.5 py-2 text-right font-medium">Impuestos</th>
              <th className="px-1.5 py-2 text-right font-medium">
                Descuento total ML
              </th>
              <th className="px-1.5 py-2 text-right font-medium">Te quedó</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([prov, v]) => (
              <tr key={prov} className="border-b border-slate-100">
                <td className="px-1.5 py-2">{prov}</td>
                <td className="num px-1.5 py-2 text-right">{v.n}</td>
                <td className="num px-1.5 py-2 text-right">{money(v.total)}</td>
                <td className="num px-1.5 py-2 text-right">
                  {money(v.taxes)}{" "}
                  <span className="text-slate-500">
                    {pct(v.total ? v.taxes / v.total : 0)}
                  </span>
                </td>
                <td className="num px-1.5 py-2 text-right font-semibold">
                  {pct(v.total ? (v.fees + v.ship) / v.total : 0)}
                </td>
                <td className="num px-1.5 py-2 text-right font-bold text-good">
                  {money(v.net)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <span className="text-xs text-slate-500">
        Descuento total = comisión + impuestos de la provincia + envío −
        bonificaciones, sobre lo vendido.
      </span>
    </Card>
  );
}

function RecalcCosts() {
  const { sales, products, params, save } = useData();
  const [msg, setMsg] = useState<string | null>(null);
  const fixable = sales.filter(
    (s) =>
      s.productId &&
      s.cost === 0 &&
      products.some(
        (p) => p.id === s.productId && productCost(p, params).total > 0,
      ),
  );
  if (!fixable.length && !msg) return null;
  return (
    <>
      {fixable.length > 0 && (
        <Button
          variant="ghost"
          onClick={async () => {
            const upd = fixable.map((s) => ({
              ...s,
              cost:
                productCost(products.find((p) => p.id === s.productId)!, params)
                  .total * s.qty,
            }));
            await save("sales", upd);
            setMsg(`Se actualizó el costo de ${upd.length} ventas.`);
          }}
        >
          Completar costo en {fixable.length} ventas
        </Button>
      )}
      {msg && (
        <span role="status" className="basis-full text-right text-sm text-good">
          {msg}
        </span>
      )}
    </>
  );
}

export default function Ventas() {
  const { sales, remove, ready } = useData();
  const [filter, setFilter] = useState<Filter>("todas");
  const [q, setQ] = useState("");
  const [month, setMonth] = useState("");
  const [editing, setEditing] = useState<Sale | "new" | null>(null);
  const [limit, setLimit] = useState(100);

  const monthsAvail = useMemo(
    () => [...new Set(sales.map((s) => s.date.slice(0, 7)))].sort().reverse(),
    [sales],
  );
  const period = rangeOf(month);
  const inPeriod = (s: Sale) =>
    !period || (s.date >= period.from && s.date <= period.to);
  const rows = useMemo(() => {
    const pr = rangeOf(month);
    return sales.filter(
      (s) =>
        (filter === "todas" || s.channel === filter) &&
        (!pr || (s.date >= pr.from && s.date <= pr.to)) &&
        (!q ||
          s.productName.toLowerCase().includes(q.toLowerCase()) ||
          (s.mlOrderId ?? "").includes(q)),
    );
  }, [sales, filter, q, month]);
  const scoped = sales.filter(inPeriod);
  const ml = summarize(scoped.filter((s) => s.channel === "ml"));
  const fu = summarize(scoped.filter((s) => s.channel === "fuera"));
  const total = ml.total + fu.total;

  return (
    <>
      <PageHeader
        kicker={month ? rangeLabel(month) : "Todo el historial"}
        title="Ventas"
      >
        <RecalcCosts />
        <Button onClick={() => setEditing("new")}>+ Registrar venta</Button>
      </PageHeader>

      {editing && (
        <Card
          title={editing === "new" ? "Nueva venta" : "Editar venta"}
          className="border-orange-300"
        >
          <SaleForm
            initial={editing === "new" ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        </Card>
      )}

      <section
        aria-label="Comparación de canales"
        className="grid gap-3 md:grid-cols-3"
      >
        <div className="rounded-2xl border border-slate-200 border-t-4 border-t-ml bg-white p-4 flex flex-col gap-2">
          <span className="text-sm font-semibold text-ml-ink">
            MercadoLibre
          </span>
          <span className="num font-display text-2xl font-bold">
            {money(ml.total)}
          </span>
          <div className="grid grid-cols-3 gap-2 text-xs text-slate-600">
            <span>
              Unidades
              <br />
              <strong className="num text-[15px] text-ink">{ml.units}</strong>
            </span>
            <span>
              Cargos ML
              <br />
              <strong className="num text-[15px] text-ink">
                {money(ml.fees)}
              </strong>
            </span>
            <span>
              Envíos
              <br />
              <strong className="num text-[15px] text-ink">
                {money(ml.shipping)}
              </strong>
            </span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 border-t-4 border-t-fuera bg-white p-4 flex flex-col gap-2">
          <span className="text-sm font-semibold text-fuera-ink">
            Ventas por fuera
          </span>
          <span className="num font-display text-2xl font-bold">
            {money(fu.total)}
          </span>
          <div className="grid grid-cols-3 gap-2 text-xs text-slate-600">
            <span>
              Unidades
              <br />
              <strong className="num text-[15px] text-ink">{fu.units}</strong>
            </span>
            <span>
              Te quedó
              <br />
              <strong className="num text-[15px] text-ink">
                {money(fu.net)}
              </strong>
            </span>
            <span>
              Margen
              <br />
              <strong className="num text-[15px] text-ink">
                {fu.total ? pct(fu.margin, 0) : "—"}
              </strong>
            </span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-3">
          <span className="text-sm font-semibold">
            Reparto de la facturación
          </span>
          {total ? (
            <>
              <div className="flex h-[18px] gap-0.5 overflow-hidden rounded-lg">
                <div className="bg-ml" style={{ flex: ml.total }} />
                <div style={{ flex: fu.total, background: "#EA580C" }} />
              </div>
              <div className="flex justify-between text-[13px]">
                <span>
                  <strong>{pct(ml.total / total, 0)}</strong> MercadoLibre
                </span>
                <span>
                  <strong>{pct(fu.total / total, 0)}</strong> Por fuera
                </span>
              </div>
            </>
          ) : (
            <span className="text-sm text-slate-500">Sin ventas todavía.</span>
          )}
        </div>
      </section>

      <SalesMovement sales={sales} />

      <ProvinceCard
        sales={scoped.filter((s) => s.channel === "ml" && s.province)}
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="Canal"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "todas", label: "Todas" },
              { value: "ml", label: "MercadoLibre" },
              { value: "fuera", label: "Por fuera" },
            ]}
          />
          <div className="flex flex-wrap gap-2">
            <select
              className="fld !w-auto"
              aria-label="Período"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            >
              {QUICK_RANGES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
              <optgroup label="Meses">
                {monthsAvail.map((m) => (
                  <option key={m} value={m}>
                    {m.slice(5)}/{m.slice(0, 4)}
                  </option>
                ))}
              </optgroup>
            </select>
            <input
              className="fld !w-56"
              type="search"
              placeholder="Buscar producto o # de venta"
              aria-label="Buscar"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
        {ready && rows.length === 0 ? (
          <Empty href="/datos" cta="Cargar Excel de MercadoLibre">
            No hay ventas con estos filtros.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-600">
                  <th className="px-1.5 py-2 font-medium">Fecha</th>
                  <th className="px-1.5 py-2 font-medium">Producto</th>
                  <th className="px-1.5 py-2 font-medium">Canal</th>
                  <th className="px-1.5 py-2 font-medium">Provincia</th>
                  <th className="px-1.5 py-2 text-right font-medium">Cant.</th>
                  <th className="px-1.5 py-2 text-right font-medium">Precio</th>
                  <th className="px-1.5 py-2 text-right font-medium">Costo</th>
                  <th className="px-1.5 py-2 text-right font-medium">
                    Cargos ML + envío
                  </th>
                  <th className="px-1.5 py-2 text-right font-medium">
                    Te quedó
                  </th>
                  <th className="px-1.5 py-2">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((s) => (
                  <tr key={s.id} className="border-b border-slate-100">
                    <td className="num px-1.5 py-2 text-slate-600">
                      {formatDate(s.date)}
                    </td>
                    <td className="px-1.5 py-2">
                      {s.productName}
                      {s.mlOrderId && (
                        <span className="block text-xs text-slate-500">
                          #{s.mlOrderId}
                        </span>
                      )}
                    </td>
                    <td className="px-1.5 py-2">
                      <ChannelBadge channel={s.channel} />
                    </td>
                    <td className="px-1.5 py-2 text-slate-600">
                      {s.province || "—"}
                    </td>
                    <td className="num px-1.5 py-2 text-right">{s.qty}</td>
                    <td className="num px-1.5 py-2 text-right">
                      {money(s.total)}
                    </td>
                    <td className="num px-1.5 py-2 text-right">
                      {money(s.cost)}
                    </td>
                    <td
                      className="num px-1.5 py-2 text-right"
                      title={
                        s.channel === "ml"
                          ? `Comisión e impuestos: ${money(s.mlFees)}${s.taxes ? ` (impuestos ${money(s.taxes)})` : ""}${s.bonus ? ` · bonificación ${money(s.bonus)}` : ""} · Envío: ${money(s.shipping)}`
                          : undefined
                      }
                    >
                      {money(s.mlFees + s.shipping)}
                      {s.total > 0 && s.channel === "ml" && (
                        <span className="block text-xs text-slate-500">
                          {pct((s.mlFees + s.shipping) / s.total, 0)}
                        </span>
                      )}
                    </td>
                    <td
                      className={`num px-1.5 py-2 text-right font-bold ${saleNet(s) >= 0 ? "text-good" : "text-bad"}`}
                    >
                      {money(saleNet(s))}
                    </td>
                    <td className="px-1.5 py-1 text-right whitespace-nowrap">
                      <button
                        type="button"
                        className="min-h-9 px-2 text-brand-ink hover:underline"
                        onClick={() => setEditing(s)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="min-h-9 px-2 text-slate-500 hover:text-bad"
                        onClick={() => {
                          if (
                            window.confirm(
                              `¿Borrar la venta de ${s.productName}?`,
                            )
                          )
                            remove("sales", [s.id]);
                        }}
                      >
                        Borrar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > limit && (
              <div className="pt-3 text-center">
                <Button variant="ghost" onClick={() => setLimit(limit + 200)}>
                  Ver más ({rows.length - limit} restantes)
                </Button>
              </div>
            )}
          </div>
        )}
        <span className="text-xs text-slate-500">
          Las ventas de MercadoLibre entran desde el Excel o la conexión; las de
          afuera las cargás con el botón naranja.
        </span>
      </Card>
    </>
  );
}
