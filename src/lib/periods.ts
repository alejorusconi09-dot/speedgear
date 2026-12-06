import { periodRange, today } from "./calc";

/** Rangos rápidos para filtrar ventas. "" = todo; "YYYY-MM" = un mes puntual. */
export const QUICK_RANGES: { value: string; label: string }[] = [
  { value: "", label: "Todo" },
  { value: "d:1", label: "Hoy" },
  { value: "d:7", label: "Últimos 7 días" },
  { value: "d:14", label: "Últimas 2 semanas" },
  { value: "d:30", label: "Últimos 30 días" },
  { value: "cierre", label: "Cierre actual (8 al 7)" },
  { value: "d:90", label: "Últimos 3 meses" },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => {
  const d = new Date(s + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};

/** Desde/hasta (inclusive) de un rango; null = sin límite. */
export function rangeOf(v: string): { from: string; to: string } | null {
  if (!v) return null;
  const t = today();
  if (v.startsWith("d:")) return { from: addDays(t, -(Number(v.slice(2)) - 1)), to: t };
  if (v === "cierre") return periodRange("cierre");
  if (/^\d{4}-\d{2}$/.test(v)) {
    const [y, m] = v.split("-").map(Number);
    return { from: `${v}-01`, to: iso(new Date(Date.UTC(y, m, 0))) };
  }
  return null;
}

export const rangeLabel = (v: string) =>
  QUICK_RANGES.find((r) => r.value === v)?.label ?? (/^\d{4}-\d{2}$/.test(v) ? `Mes ${v.slice(5)}/${v.slice(0, 4)}` : "Todo el historial");

/** Lunes de la semana de una fecha. */
export const weekStart = (s: string) => {
  const d = new Date(s + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7;
  return addDays(s, -dow);
};
