import * as XLSX from "xlsx-js-style";
import { gramCost, mlResult, productCost } from "./calc";
import type { Expense, Params, Product, Sale } from "./types";

/** "MLA1, MLA2 mla3" → ["MLA1","MLA2","MLA3"] */
export const mlIds = (s: string) => (s || "").toUpperCase().split(/[\s,;]+/).filter(Boolean);

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const MONTHS: Record<string, number> = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };

/** "4 de diciembre de 2026 14:20 hs." · "04/12/2026" · Date · número de Excel → "2026-12-04" */
export function parseDate(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}` : null;
  }
  const s = norm(v);
  let m = s.match(/(\d{1,2}) de ([a-z]+) de (\d{4})/);
  if (m && MONTHS[m[2]]) return `${m[3]}-${String(MONTHS[m[2]]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

/** "$ 46.000,50" · "-6300" · 46000 → número */
export function parseNum(v: unknown): number {
  if (typeof v === "number") return v;
  const s = String(v ?? "").replace(/[^\d,.-]/g, "");
  if (!s) return 0;
  const n = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : /\.\d{3}(\.|$)/.test(s) ? s.replace(/\./g, "") : s;
  return Number(n) || 0;
}

type Col = "order" | "date" | "status" | "units" | "income" | "fees" | "shipIncome" | "shipCost" | "refunds" | "total" | "itemId" | "title" | "unitPrice" | "buyer" | "taxes" | "bonus" | "fixedFee" | "cuotasFee" | "province";

const MATCHERS: [Col, (h: string) => boolean][] = [
  ["order", (h) => h.startsWith("# de venta") || h === "numero de venta" || h === "id de venta" || h === "order id"],
  ["date", (h) => h.startsWith("fecha de venta") || h === "fecha"],
  ["status", (h) => h === "estado"],
  ["units", (h) => h === "unidades" || h === "cantidad"],
  ["income", (h) => h.startsWith("ingresos por productos")],
  ["fees", (h) => h.startsWith("cargo por venta")],
  ["fixedFee", (h) => h === "costo fijo"],
  ["cuotasFee", (h) => h.startsWith("costo por ofrecer cuotas")],
  ["taxes", (h) => h === "impuestos"],
  ["bonus", (h) => h.startsWith("descuentos y bonificaciones")],
  ["shipIncome", (h) => h.startsWith("ingresos por envio")],
  ["shipCost", (h) => h.startsWith("costos de envio")],
  ["refunds", (h) => h.startsWith("anulaciones y reembolsos")],
  ["total", (h) => h.startsWith("total")],
  ["itemId", (h) => h.startsWith("# de publicacion") || h === "id de publicacion"],
  ["title", (h) => h.startsWith("titulo de la publicacion") || h === "titulo"],
  ["unitPrice", (h) => h.startsWith("precio unitario")],
  ["buyer", (h) => h === "comprador"],
];

export type ParsedSale = Sale & { matched: boolean; cancelled: boolean; duplicate: boolean };
export type ParseResult = { kind: string; sheet: string; rows: ParsedSale[]; headerRow: number; missing: Col[] };

export async function parseMlSalesFile(file: File, products: Product[], params: Params, existing: Sale[]): Promise<ParseResult> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  const existingIds = new Set(existing.map((s) => s.mlOrderId).filter(Boolean));
  const byItem = new Map(products.flatMap((p) => mlIds(p.mlItemId).map((id) => [id, p] as const)));
  const byName = products.map((p) => ({ p, n: norm(p.name) }));

  for (const sheet of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheet], { header: 1, raw: true, defval: "" });
    // Buscar la fila de encabezados (ML pone varias filas de título arriba).
    let headerRow = -1;
    const cols: Partial<Record<Col, number>> = {};
    for (let r = 0; r < Math.min(grid.length, 40); r++) {
      const hs = (grid[r] ?? []).map(norm);
      const found: Partial<Record<Col, number>> = {};
      hs.forEach((h, i) => {
        for (const [c, f] of MATCHERS) if (found[c] == null && h && f(h)) found[c] = i;
      });
      const second = hs.findIndex((h, i) => h === "estado" && i !== found.status);
      if (second >= 0) found.province = second;
      if (found.order != null && found.date != null) {
        headerRow = r;
        Object.assign(cols, found);
        break;
      }
    }
    if (headerRow < 0) continue;

    const get = (row: unknown[], c: Col) => (cols[c] == null ? "" : row[cols[c]!]);
    const rows: ParsedSale[] = [];
    type Money = { income: number; fees: number; taxes: number; bonus: number; shipping: number; deposited: number | null; province: string; status: string; order: string };
    const moneyOf = (row: unknown[]): Money => {
      const totalRaw = get(row, "total");
      return {
        income: parseNum(get(row, "income")),
        fees: Math.abs(parseNum(get(row, "fees"))) + Math.abs(parseNum(get(row, "fixedFee"))) + Math.abs(parseNum(get(row, "cuotasFee"))),
        taxes: Math.abs(parseNum(get(row, "taxes"))),
        bonus: Math.abs(parseNum(get(row, "bonus"))),
        shipping: Math.max(0, Math.abs(parseNum(get(row, "shipCost"))) - Math.abs(parseNum(get(row, "shipIncome")))),
        // "Total (ARS)" es lo que ML te deposita: incluye comisión, impuestos de la provincia, envío y bonificaciones.
        deposited: cols.total != null && String(totalRaw).trim() !== "" ? parseNum(totalRaw) : null,
        province: String(get(row, "province") ?? "").trim(),
        status: String(get(row, "status") ?? ""),
        order: String(get(row, "order")).trim(),
      };
    };
    type Item = { order: string; date: string; units: number; title: string; itemId: string; status: string; weight: number };
    const push = (it: Item, m: Money, share: number, packOrder?: string) => {
      const income = m.income * share;
      const shipping = m.shipping * share;
      const taxes = m.taxes * share;
      const bonus = m.bonus * share;
      const deposited = m.deposited == null ? null : m.deposited * share;
      const mlFees = deposited != null && income ? Math.max(0, income - deposited - shipping) : m.fees * share + taxes - bonus;
      const product = byItem.get(it.itemId) ?? byName.find((x) => x.n && norm(it.title).includes(x.n))?.p ?? null;
      const status = packOrder ? `${it.status} (paquete #${packOrder})` : it.status;
      rows.push({
        id: `ml-${it.order}${it.itemId ? "-" + it.itemId : ""}`,
        date: it.date,
        productId: product?.id ?? null,
        productName: product?.name ?? (it.title || it.itemId || "Sin título"),
        channel: "ml",
        qty: it.units,
        total: income,
        cost: product ? productCost(product, params).total * it.units : 0,
        mlFees,
        shipping,
        ads: 0,
        payment: "MercadoLibre",
        mlOrderId: it.order,
        mlItemId: it.itemId,
        province: m.province,
        taxes,
        bonus,
        status,
        source: "excel",
        note: it.title && product ? it.title : "",
        matched: !!product,
        cancelled: /cancel|devuel|reembols/i.test(it.status) || /cancel/i.test(m.status),
        duplicate: existingIds.has(it.order) || (!!packOrder && existingIds.has(packOrder)),
      });
    };

    // Un paquete (compra de varios productos) viene como una fila con la plata ("Paquete de N productos")
    // seguida de N filas con cada producto sin montos. La plata se reparte entre esos productos
    // según su precio de venta, así cada producto suma lo suyo y nada se cuenta dos veces.
    let pack: { m: Money; n: number; items: Item[] } | null = null;
    const flush = () => {
      if (!pack) return;
      const totalW = pack.items.reduce((a, i) => a + i.weight, 0);
      for (const it of pack.items) push(it, pack.m, totalW ? it.weight / totalW : 1 / pack.items.length, pack.m.order);
      pack = null;
    };

    for (const row of grid.slice(headerRow + 1)) {
      const order = String(get(row, "order")).trim();
      const date = parseDate(get(row, "date"));
      if (!order || !date) continue;
      const title = String(get(row, "title") ?? "").trim();
      const itemId = String(get(row, "itemId") ?? "").trim().toUpperCase();
      const m = moneyOf(row);
      const packHeader = m.status.match(/^paquete (?:de (\d+) productos|cancelado)/i);
      if (!title && !itemId && packHeader) {
        flush();
        pack = { m, n: Number(packHeader[1]) || 0, items: [] };
        continue;
      }
      const units = parseNum(get(row, "units")) || 1;
      const it: Item = { order, date, units, title, itemId, status: m.status, weight: (parseNum(get(row, "unitPrice")) || 1) * units };
      const hasMoney = m.income !== 0 || (m.deposited ?? 0) !== 0;
      if (pack && !hasMoney) {
        pack.items.push(it);
        if (pack.n && pack.items.length >= pack.n) flush();
        continue;
      }
      flush();
      if (!title && !itemId && !hasMoney) continue;
      if (!m.income) m.income = parseNum(get(row, "unitPrice")) * units;
      push(it, m, 1);
    }
    flush();
    const missing = (["income", "fees", "shipCost", "itemId", "title"] as Col[]).filter((c) => cols[c] == null);
    return { kind: "Reporte de ventas de MercadoLibre", sheet, rows, headerRow: headerRow + 1, missing };
  }
  throw new Error("No encontré las columnas \"# de venta\" y \"Fecha de venta\". ¿Es el reporte de Ventas de MercadoLibre?");
}

/** Exporta la planilla completa a un .xlsx con el mismo formato de colores que tu Excel. */
export function exportWorkbook(products: Product[], expenses: Expense[], params: Params) {
  const head = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "0F172A" } } };
  const input = { font: { color: { rgb: "1D4ED8" }, bold: true }, fill: { fgColor: { rgb: "FEF9C3" } } };
  const style = (ws: XLSX.WorkSheet, inputCols: number[], rows: number) => {
    const range = XLSX.utils.decode_range(ws["!ref"]!);
    for (let c = range.s.c; c <= range.e.c; c++) {
      const h = ws[XLSX.utils.encode_cell({ r: 0, c })];
      if (h) h.s = head;
      for (let r = 1; r <= rows; r++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (cell && inputCols.includes(c)) cell.s = input;
      }
    }
    ws["!cols"] = Array.from({ length: range.e.c + 1 }, (_, i) => ({ wch: i === 0 ? 38 : 16 }));
  };

  const margen = products.map((p) => {
    const cost = productCost(p, params).total;
    const r = p.price ? mlResult(p.price, cost, params, { cuotas: p.offersCuotas, freeShipping: p.freeShipping }) : null;
    return {
      Producto: p.name, "Publicación": p.mlItemId, "Precio ML": p.price ?? "", "Costo del producto": Math.round(cost),
      "Comisión ML": r ? Math.round(r.commission) : "", "¿Cuotas?": p.offersCuotas ? "Sí" : "No", "Costo cuotas": r ? Math.round(r.cuotas) : "",
      "¿Envío gratis?": p.freeShipping ? "Sí" : "No", "Envío": r ? r.shipping : "", "Te queda": r ? Math.round(r.net) : "",
      Margen: r ? Math.round(r.margin * 1000) / 10 + " %" : "", "Precio por fuera": p.directPrice ?? "", Activo: p.active ? "Sí" : "No", Nota: p.note,
    };
  });
  const costos = products.map((p) => {
    const c = productCost(p, params);
    return {
      Producto: p.name, Unidades: p.units, "Cuadro USD c/u": p.frameUsd || "", "Cuadro ARS": Math.round(c.frame), Gramos: p.grams || "",
      Filamento: Math.round(c.filament), Insumos: p.items.map((i) => `${i.name}: ${i.amount}`).join(" · "), "Total insumos": c.items,
      "Costo fijo": p.fixedCost ?? "", "Costo venta": Math.round(c.total), "Por unidad": Math.round(c.perUnit),
    };
  });
  const gastos = expenses.map((e) => ({ Concepto: e.name, "Monto mensual": e.amount, Tipo: e.type, Nota: e.note }));
  const pars = [
    ["Dólar del importador", params.dolar], ["Rollo de filamento", params.rollo], ["Peso del rollo (g)", params.pesoRollo],
    ["Porcentaje de falla", params.falla], ["Costo por gramo con falla", gramCost(params)], ["Comisión ML", params.comision],
    ["Costo por ofrecer cuotas", params.cuotas], ["Envío gratis promedio", params.envio], ["Objetivo de ganancia mensual", params.objetivo],
  ].map(([Concepto, Valor]) => ({ Concepto, Valor }));

  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: object[], inputs: number[]) => {
    const ws = XLSX.utils.json_to_sheet(rows);
    style(ws, inputs, rows.length);
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add("Margen ML", margen, [2, 5, 7, 11]);
  add("Costos", costos, [1, 2, 4, 8]);
  add("Gastos fijos", gastos, [1, 2]);
  add("Parametros", pars, [1]);
  XLSX.writeFile(wb, `SpeedGear ${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * Importa productos desde un Excel con una hoja "Productos" (o la primera hoja) y columnas:
 * Producto · Tipo · Unidades por venta · Costo por venta · Precio ML · Precio por fuera · Publicación ML · Cuotas · Envío gratis · Nota
 * Si el producto ya existe (mismo nombre), actualiza sus datos; si no, lo crea con el costo como costo fijo.
 */
export async function parseProductsFile(file: File, existing: Product[]): Promise<{ products: Product[]; created: number; updated: number }> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = wb.SheetNames.find((n) => norm(n).startsWith("producto")) ?? wb.SheetNames[0];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheet], { header: 1, raw: true, defval: "" });
  const hr = grid.findIndex((r) => (r ?? []).some((c) => norm(c) === "producto"));
  if (hr < 0) throw new Error('No encontré la columna "Producto".');
  const heads = grid[hr].map(norm);
  const col = (...names: string[]) => heads.findIndex((h) => names.some((n) => h.startsWith(n)));
  const c = {
    name: col("producto"), kind: col("tipo"), units: col("unidades"), cost: col("costo"), price: col("precio ml", "precio de venta"),
    direct: col("precio por fuera", "precio directo"), ml: col("publicacion"), cuotas: col("cuotas", "¿cuotas"), envio: col("envio gratis", "¿envio"), note: col("nota"),
  };
  const yes = (v: unknown) => /^(si|sí|s|x|true|1)$/i.test(String(v ?? "").trim());
  const byName = new Map(existing.map((p) => [norm(p.name), p]));
  let created = 0, updated = 0;
  const out: Product[] = [];
  for (const row of grid.slice(hr + 1)) {
    const name = String(row[c.name] ?? "").trim();
    if (!name) continue;
    const get = (i: number) => (i >= 0 ? row[i] : "");
    const num = (i: number) => (i >= 0 && String(row[i]).trim() !== "" ? parseNum(row[i]) : null);
    const kindRaw = norm(get(c.kind));
    const kind: Product["kind"] = kindRaw.includes("3d") ? "3d" : kindRaw.includes("cuadro") ? "cuadro" : "otro";
    const prev = byName.get(norm(name));
    const base: Product = prev ?? {
      id: (typeof crypto !== "undefined" && "randomUUID" in crypto) ? crypto.randomUUID() : String(Date.now() + Math.random()),
      name, kind, units: 1, frameUsd: 0, frameArs: 0, grams: 0, items: [], fixedCost: null, price: null, directPrice: null,
      mlItemId: "", offersCuotas: false, freeShipping: true, active: true, note: "",
    };
    const p: Product = { ...base };
    if (c.kind >= 0 && kindRaw) p.kind = kind;
    if (num(c.units)) p.units = num(c.units)!;
    // El costo del Excel solo reemplaza al desglose si el producto es nuevo o ya tenía costo fijo.
    if (num(c.cost) != null && (!prev || prev.fixedCost != null || prev.items.length === 0)) p.fixedCost = num(c.cost);
    if (c.price >= 0) p.price = num(c.price);
    if (c.direct >= 0) p.directPrice = num(c.direct);
    if (c.ml >= 0 && String(get(c.ml)).trim()) p.mlItemId = String(get(c.ml)).trim().toUpperCase();
    if (c.cuotas >= 0 && String(get(c.cuotas)).trim()) p.offersCuotas = yes(get(c.cuotas));
    if (c.envio >= 0 && String(get(c.envio)).trim()) p.freeShipping = yes(get(c.envio));
    if (c.note >= 0 && String(get(c.note)).trim()) p.note = String(get(c.note)).trim();
    if (prev) updated++; else created++;
    out.push(p);
  }
  if (!out.length) throw new Error("El archivo no tiene productos.");
  return { products: out, created, updated };
}

/* ---------- Reporte de Facturación de MercadoLibre ---------- */

export type InvoiceResult = {
  /** Inicio del cierre (día 8) al que corresponden los cargos. */
  cierre: string;
  from: string;
  to: string;
  total: number;
  parts: { label: string; amount: number }[];
  /** Cargos que ML ya te descontó en cada venta (solo informativo: no se restan de nuevo). */
  alreadyCharged: number;
};

const cierreOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const s = d >= 8 ? new Date(Date.UTC(y, m - 1, 8)) : new Date(Date.UTC(y, m - 2, 8));
  return s.toISOString().slice(0, 10);
};

/**
 * Lee el "Reporte de Facturación" de ML y suma solo lo que ML te cobra aparte en la factura
 * ("Cobrado de la operación" = No): publicidad, percepciones de IIBB, Mi página, Full, etc.
 * Los cargos anulados no se cuentan.
 */
export async function parseMlInvoiceFile(file: File): Promise<InvoiceResult> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  for (const sheet of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheet], { header: 1, raw: true, defval: "" });
    const hr = grid.findIndex((r) => r.some((c) => norm(c) === "cobrado de la operacion") && r.some((c) => norm(c) === "valor del cargo"));
    if (hr < 0) continue;
    const heads = grid[hr].map(norm);
    const ci = (n: string) => heads.indexOf(n);
    const cDate = ci("fecha del cargo"), cDet = ci("detalle"), cCob = ci("cobrado de la operacion"), cSt = ci("estado del cargo"), cVal = ci("valor del cargo");
    const parts = new Map<string, number>();
    const cierres = new Map<string, number>();
    let from = "9999", to = "0000", already = 0;
    for (const r of grid.slice(hr + 1)) {
      const det = String(r[cDet] ?? "").trim();
      const val = r[cVal];
      if (!det || typeof val !== "number" && !/^-?[\d.,]+$/.test(String(val).trim())) continue;
      const amount = parseNum(val);
      const date = parseDate(r[cDate]);
      if (date) {
        if (date < from) from = date;
        if (date > to) to = date;
        cierres.set(cierreOf(date), (cierres.get(cierreOf(date)) ?? 0) + 1);
      }
      if (/anulad/.test(norm(r[cSt])) || /^anulacion/.test(norm(det))) continue;
      const cob = norm(r[cCob]);
      if (cob === "si") {
        already += amount;
        continue;
      }
      if (cob !== "no") continue;
      const n = norm(det);
      const label = /publicidad|ads/.test(n)
        ? "Publicidad (Product Ads)"
        : /iibb|ingresos brutos|percepcion|impuesto/.test(n)
          ? "Percepciones de Ingresos Brutos"
          : /mi pagina/.test(n)
            ? "Mi página"
            : /full/.test(n)
              ? "Almacenamiento Full"
              : det;
      parts.set(label, (parts.get(label) ?? 0) + amount);
    }
    const cierre = [...cierres].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!cierre) throw new Error("El reporte no tiene cargos.");
    const list = [...parts].map(([label, amount]) => ({ label, amount: Math.round(amount * 100) / 100 })).sort((a, b) => b.amount - a.amount);
    return { cierre, from, to, total: list.reduce((a, p) => a + p.amount, 0), parts: list, alreadyCharged: already };
  }
  const names = wb.SheetNames.map(norm).join(" ");
  if (/pagos|notas de credito/.test(names)) throw new Error('Este es el "Reporte de Pagos". Subí el "Reporte de Facturación de MercadoLibre", que es el que trae el detalle de cada cargo.');
  if (/almacenamiento/.test(names)) throw new Error('Este es el reporte de cargos de Full. Subí el "Reporte de Facturación de MercadoLibre": ya incluye lo de Full.');
  throw new Error('No reconozco este archivo. Subí el "Reporte de Facturación de MercadoLibre" (Facturación → Reportes).');
}
