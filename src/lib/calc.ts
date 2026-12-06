import type { Expense, Params, Product, Sale } from "./types";

export const money = (n: number | null | undefined, opts: { sign?: boolean } = {}) => {
  if (n == null || Number.isNaN(n)) return "—";
  const r = Math.round(n);
  const s = Math.abs(r).toLocaleString("es-AR");
  if (r < 0) return "−$" + s;
  return (opts.sign && r > 0 ? "+$" : "$") + s;
};

export const pct = (n: number | null | undefined, digits = 1) =>
  n == null || !Number.isFinite(n) ? "—" : (n * 100).toFixed(digits).replace(".", ",") + " %";

/** Costo por gramo de filamento incluyendo el porcentaje de falla. */
export const gramCost = (p: Params) => (p.pesoRollo ? p.rollo / p.pesoRollo : 0) * (1 + p.falla);
/** Costo de luz por hora de impresión: kW de la impresora × precio del kWh. */
export const hourCost = (p: Params) => ((p.printerW ?? 95) / 1000) * (p.kwh ?? 340);

export type CostBreakdown = {
  frame: number;
  filament: number;
  light: number;
  items: number;
  total: number; // costo de una venta (todas las unidades del combo)
  computed: number; // cuadro + filamento + insumos (aunque haya costo fijo)
  perUnit: number;
};

export function productCost(prod: Product, params: Params): CostBreakdown {
  const units = prod.units || 1;
  const frame = prod.frameUsd ? prod.frameUsd * params.dolar * units : prod.frameArs || 0;
  const filament = (prod.grams || 0) * gramCost(params);
  const light = (prod.printHours || 0) * hourCost(params);
  const items = prod.items.reduce((a, i) => a + (Number(i.amount) || 0), 0);
  const computed = frame + filament + light + items;
  const total = prod.fixedCost != null ? prod.fixedCost : computed;
  return { frame, filament, light, items, total, computed, perUnit: total / units };
}

export type MlResult = {
  price: number;
  cost: number;
  commission: number;
  cuotas: number;
  shipping: number;
  ads: number;
  net: number;
  margin: number;
};

export function mlResult(
  price: number,
  cost: number,
  params: Params,
  o: { cuotas: boolean; freeShipping: boolean; ads?: number; channel?: "ml" | "fuera" },
): MlResult {
  const isMl = (o.channel ?? "ml") === "ml";
  const commission = isMl ? price * params.comision : 0;
  const cuotas = isMl && o.cuotas ? price * params.cuotas : 0;
  const shipping = isMl && o.freeShipping ? params.envio : 0;
  const ads = o.ads ?? 0;
  const net = price - cost - commission - cuotas - shipping - ads;
  return { price, cost, commission, cuotas, shipping, ads, net, margin: price ? net / price : 0 };
}

/** Precio necesario para que quede `target` por venta. */
export function priceFor(
  target: number,
  cost: number,
  params: Params,
  o: { cuotas: boolean; freeShipping: boolean; ads?: number; channel?: "ml" | "fuera" },
) {
  const isMl = (o.channel ?? "ml") === "ml";
  const rate = isMl ? params.comision + (o.cuotas ? params.cuotas : 0) : 0;
  const ship = isMl && o.freeShipping ? params.envio : 0;
  return (target + cost + ship + (o.ads ?? 0)) / (1 - rate);
}

export const saleNet = (s: Sale) => s.total - s.cost - s.mlFees - s.shipping - s.ads;

/** Gastos fijos que se repiten todos los meses (sin las facturas de cada cierre). */
export const businessExpenses = (ex: Expense[]) =>
  ex.filter((e) => e.type === "Negocio" && !e.cierre && !e.date).reduce((a, e) => a + e.amount, 0);
export const personalExpenses = (ex: Expense[]) =>
  ex.filter((e) => e.type === "Personal" && !e.cierre && !e.date).reduce((a, e) => a + e.amount, 0);
/** Gastos imprevistos reales (con fecha) dentro del rango. */
export const unexpectedIn = (ex: Expense[], from: string, to: string) => ex.filter((e) => e.date && e.date >= from && e.date <= to);
/** Reserva mensual para imprevistos: los gastos fijos de "imprevistos" y "máquinas y arreglos". */
export const unexpectedReserve = (ex: Expense[]) =>
  ex.filter((e) => !e.cierre && !e.date && /imprevist|arreglo|maquina|máquina/i.test(e.name)).reduce((a, e) => a + e.amount, 0);
/** Facturas de ML (u otros gastos de un cierre puntual) cuyo cierre empieza dentro del rango. */
export const cierreExpenses = (ex: Expense[], from: string, to: string) =>
  ex.filter((e) => e.cierre && e.cierre >= from && e.cierre <= to).reduce((a, e) => a + e.amount, 0);
/** Publicidad de las facturas de ML cuyo cierre empieza dentro del rango. */
export const cierreAds = (ex: Expense[], from: string, to: string) =>
  ex.filter((e) => e.cierre && e.cierre >= from && e.cierre <= to).reduce((a, e) => a + (e.ads ?? 0), 0);
/** Últimos n cierres (del 8 al 7), del más nuevo al más viejo. */
export function recentCierres(n = 12, ref = new Date()) {
  const out: { from: string; to: string }[] = [];
  const first = periodRange("cierre", ref);
  const [y, m] = first.from.split("-").map(Number);
  for (let i = 0; i < n; i++) {
    const s = new Date(Date.UTC(y, m - 1 - i, 8));
    const e = new Date(Date.UTC(y, m - i, 7));
    out.push({ from: s.toISOString().slice(0, 10), to: e.toISOString().slice(0, 10) });
  }
  return out;
}

export type Period = "cierre" | "mes" | "trimestre" | "anio" | "todo";

export function periodRange(period: Period, ref = new Date()): { from: string; to: string; months: number } {
  const y = ref.getFullYear();
  const m = ref.getMonth();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (period === "cierre") {
    // Cierre de Alejo: del 8 de un mes al 7 del siguiente.
    const start = ref.getDate() >= 8 ? new Date(Date.UTC(y, m, 8)) : new Date(Date.UTC(y, m - 1, 8));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 7));
    return { from: iso(start), to: iso(end), months: 1 };
  }
  if (period === "mes") return { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(new Date(Date.UTC(y, m + 1, 0))), months: 1 };
  if (period === "trimestre") return { from: iso(new Date(Date.UTC(y, m - 2, 1))), to: iso(new Date(Date.UTC(y, m + 1, 0))), months: 3 };
  if (period === "anio") return { from: `${y}-01-01`, to: `${y}-12-31`, months: m + 1 };
  return { from: "0000-01-01", to: "9999-12-31", months: 0 };
}

export function summarize(sales: Sale[]) {
  const total = sales.reduce((a, s) => a + s.total, 0);
  const cost = sales.reduce((a, s) => a + s.cost, 0);
  const fees = sales.reduce((a, s) => a + s.mlFees, 0);
  const shipping = sales.reduce((a, s) => a + s.shipping, 0);
  const ads = sales.reduce((a, s) => a + s.ads, 0);
  const units = sales.reduce((a, s) => a + s.qty, 0);
  const net = total - cost - fees - shipping - ads;
  return { total, cost, fees, shipping, ads, units, net, count: sales.length, margin: total ? net / total : 0 };
}

export const monthKey = (d: string) => d.slice(0, 7);
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
export const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`;

export function byMonth(sales: Sale[], last = 12) {
  const map = new Map<string, { ml: number; fuera: number; net: number }>();
  for (const s of sales) {
    const k = monthKey(s.date);
    const v = map.get(k) ?? { ml: 0, fuera: 0, net: 0 };
    v[s.channel] += s.total;
    v.net += saleNet(s);
    map.set(k, v);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-last)
    .map(([k, v]) => ({ key: k, label: monthLabel(k), ...v }));
}

export const formatDate = (d: string) => {
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y.slice(2)}`;
};

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
