// Presupuestos para clientes: datos, totales y armado del PDF de una sola hoja (A4).

export type QuoteLine = { id: string; product: string; size: string; qty: number; unit: number };

export type Quote = {
  number: number;
  date: string; // YYYY-MM-DD
  validDays: number;
  client: string;
  contact: string;
  payment: string;
  adjust: number; // 0.1 = 10 % de recargo, -0.1 = 10 % de descuento (sobre los productos)
  shipping: number;
  shippingNote: string; // p. ej. "Andreani a domicilio"
  delivery: string; // plazo de entrega
  lines: QuoteLine[];
  notes: string;
};

export type Brand = {
  name: string;
  tagline: string;
  instagram: string;
  whatsapp: string;
  email: string;
  logo: string | null; // dataURL PNG/JPG
};

export const PAYMENTS = ["Transferencia", "Efectivo", "Mercado Pago", "Tarjeta de crédito", "Tarjeta de débito"];
export const SIZES = ["A5", "A4", "A3", "20 x 30 cm", "30 x 40 cm", "40 x 60 cm"];

export const defaultBrand: Brand = { name: "SpeedGear", tagline: "Cuadros y piezas 3D", instagram: "", whatsapp: "", email: "", logo: null };

export const newLine = (): QuoteLine => ({ id: Math.random().toString(36).slice(2, 9), product: "", size: "", qty: 1, unit: 0 });

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const newQuote = (number: number): Quote => ({
  number,
  date: today(),
  validDays: 7,
  client: "",
  contact: "",
  payment: "Transferencia",
  adjust: 0,
  shipping: 0,
  shippingNote: "",
  delivery: "",
  lines: [newLine()],
  notes: "",
});

export function quoteTotals(q: Quote) {
  const lines = q.lines.filter((l) => l.product.trim() || l.unit);
  const subtotal = lines.reduce((s, l) => s + l.qty * l.unit, 0);
  const adjust = Math.round(subtotal * q.adjust);
  const units = lines.reduce((s, l) => s + l.qty, 0);
  return { lines, subtotal, adjust, units, total: subtotal + adjust + q.shipping };
}

/** $ 12.345 con separador de miles argentino y signo menos ASCII (la fuente del PDF no tiene el "−"). */
export const ars = (n: number) => (n < 0 ? "-$ " : "$ ") + Math.abs(Math.round(n)).toLocaleString("es-AR");
export const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};
export const addDays = (iso: string, days: number) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};
export const quoteNo = (n: number) => String(n).padStart(4, "0");
export const adjustLabel = (a: number) => (a < 0 ? "Descuento" : "Recargo") + ` ${String(+Math.abs(a * 100).toFixed(1)).replace(".", ",")} %`;

const INK = "#0f172a";
const BRAND = "#ea580c";
const SOFT = "#f4f5f7";
const MUTED = "#64748b";

/** Arma el PDF (A4, siempre una sola hoja) y lo descarga. */
export async function downloadQuotePdf(q: Quote, brand: Brand) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  const M = 14;
  const t = quoteTotals(q);

  // ── Encabezado con la marca ──
  doc.setFillColor(INK);
  doc.rect(0, 0, W, 44, "F");
  // líneas de velocidad
  doc.setFillColor(BRAND);
  [0, 9, 18].forEach((dx, i) => {
    const x = 118 + dx;
    doc.setGState(doc.GState({ opacity: 0.35 + i * 0.25 }));
    doc.lines([[6, 0], [-14, 44], [-6, 0]], x + 8, 0, [1, 1], "F", true);
  });
  doc.setGState(doc.GState({ opacity: 1 }));
  doc.rect(0, 44, W, 1.6, "F");

  if (brand.logo) {
    const fmt = brand.logo.startsWith("data:image/png") ? "PNG" : "JPEG";
    const props = doc.getImageProperties(brand.logo);
    const h = 22;
    const w = Math.min(40, (props.width / props.height) * h);
    doc.addImage(brand.logo, fmt, M, 11, w, h);
    drawBrandText(doc, brand, M + w + 5);
  } else {
    drawLogoMark(doc, M, 11, 22);
    drawBrandText(doc, brand, M + 27);
  }

  doc.setTextColor("#ffffff");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("PRESUPUESTO", W - M, 18, { align: "right" });
  doc.setFontSize(11);
  doc.setTextColor(BRAND);
  doc.text(`Nº ${quoteNo(q.number)}`, W - M, 25, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor("#cbd5e1");
  doc.text(`Fecha ${fmtDate(q.date)}`, W - M, 31, { align: "right" });
  doc.text(`Válido hasta ${fmtDate(addDays(q.date, q.validDays))}`, W - M, 36, { align: "right" });

  // ── Cliente y condiciones ──
  let y = 53;
  const half = (W - 2 * M - 6) / 2;
  doc.setFillColor(SOFT);
  doc.roundedRect(M, y, half, 30, 3, 3, "F");
  doc.roundedRect(M + half + 6, y, half, 30, 3, 3, "F");
  doc.setFillColor(BRAND);
  doc.rect(M, y + 4, 1.2, 22, "F");
  label(doc, "CLIENTE", M + 6, y + 8);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(INK);
  doc.text(fit(doc, q.client || "-", half - 10), M + 6, y + 16);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(MUTED);
  if (q.contact) doc.text(fit(doc, q.contact, half - 10), M + 6, y + 23);

  const rx = M + half + 12;
  const rows: [string, string][] = [["FORMA DE PAGO", q.payment || "-"]];
  if (q.delivery) rows.push(["ENTREGA", q.delivery]);
  rows.push(["UNIDADES", String(t.units)]);
  rows.forEach(([k, v], i) => {
    const ry = y + 8 + i * 8;
    label(doc, k, rx, ry);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(INK);
    doc.text(fit(doc, v, half - 42), rx + 30, ry);
  });

  // ── Tabla de productos ──
  y = 92;
  const cols = { prod: M + 4, size: 104, qty: 133, unit: 165, sub: W - M - 4 };
  doc.setFillColor(INK);
  doc.roundedRect(M, y, W - 2 * M, 9, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor("#ffffff");
  doc.text("PRODUCTO", cols.prod, y + 6);
  doc.text("TAMAÑO", cols.size, y + 6);
  doc.text("CANT.", cols.qty, y + 6, { align: "center" });
  doc.text("PRECIO UNIT.", cols.unit, y + 6, { align: "right" });
  doc.text("SUBTOTAL", cols.sub, y + 6, { align: "right" });
  y += 9;

  // Lo que va debajo de la tabla ocupa ~70 mm; la tabla se achica para que todo entre en una hoja.
  const tableBottom = 297 - 16 - 62;
  const n = Math.max(1, t.lines.length);
  const rowH = Math.min(10, (tableBottom - y) / n);
  const fs = Math.max(6, Math.min(10, rowH * 1.05));
  t.lines.forEach((l, i) => {
    if (i % 2) {
      doc.setFillColor("#fafafa");
      doc.rect(M, y, W - 2 * M, rowH, "F");
    }
    doc.setDrawColor("#e2e8f0");
    doc.setLineWidth(0.2);
    doc.line(M, y + rowH, W - M, y + rowH);
    const by = y + rowH / 2 + fs * 0.13;
    doc.setFontSize(fs);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(INK);
    doc.text(fit(doc, l.product || "-", cols.size - cols.prod - 4), cols.prod, by);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(MUTED);
    doc.text(fit(doc, l.size || "-", cols.qty - cols.size - 10), cols.size, by);
    doc.setTextColor(INK);
    doc.text(String(l.qty), cols.qty, by, { align: "center" });
    doc.text(ars(l.unit), cols.unit, by, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.text(ars(l.qty * l.unit), cols.sub, by, { align: "right" });
    y += rowH;
  });

  // ── Totales ──
  y = Math.max(y + 8, 0);
  const tx = 118;
  const tw = W - M - tx;
  const totalRows: [string, string][] = [["Subtotal productos", ars(t.subtotal)]];
  if (q.adjust) totalRows.push([adjustLabel(q.adjust), ars(t.adjust)]);
  totalRows.push([q.shippingNote ? `Envío · ${q.shippingNote}` : "Envío", q.shipping ? ars(q.shipping) : "Sin cargo"]);
  const totalsTop = y;
  totalRows.forEach(([k, v]) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(MUTED);
    doc.text(fit(doc, k, tw - 32), tx, y + 4);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(INK);
    doc.text(v, W - M, y + 4, { align: "right" });
    y += 7;
  });
  y += 1;
  doc.setFillColor(BRAND);
  doc.roundedRect(tx - 4, y, tw + 4, 15, 3, 3, "F");
  doc.setTextColor("#ffffff");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("TOTAL", tx + 1, y + 9.6);
  doc.setFontSize(18);
  doc.text(ars(t.total), W - M - 4, y + 10.2, { align: "right" });

  // ── Notas / condiciones (columna izquierda) ──
  const notes = q.notes.trim();
  if (notes) {
    const nw = tx - M - 14;
    label(doc, "CONDICIONES Y NOTAS", M, totalsTop + 4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor("#334155");
    const linesTxt = (doc.splitTextToSize(notes, nw) as string[]).slice(0, 9);
    doc.text(linesTxt, M, totalsTop + 10, { lineHeightFactor: 1.35 });
  }

  // ── Pie con contactos ──
  doc.setFillColor(INK);
  doc.rect(0, 297 - 16, W, 16, "F");
  doc.setFillColor(BRAND);
  doc.rect(0, 297 - 16, W, 0.8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(BRAND);
  doc.text("¡Gracias por elegirnos!", M, 297 - 6.5);
  const contacts = [brand.instagram && `Instagram ${brand.instagram.startsWith("@") ? brand.instagram : "@" + brand.instagram}`, brand.whatsapp && `WhatsApp ${brand.whatsapp}`, brand.email].filter(Boolean).join("   ·   ");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor("#e2e8f0");
  if (contacts) doc.text(fit(doc, contacts, 125), W - M, 297 - 6.5, { align: "right" });

  const safe = (q.client || "cliente").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
  doc.save(`Presupuesto-${quoteNo(q.number)}-${safe}.pdf`);
}

type Doc = InstanceType<typeof import("jspdf").jsPDF>;

function label(doc: Doc, s: string, x: number, y: number) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(BRAND);
  doc.text(s, x, y, { charSpace: 0.4 });
}

/** Corta el texto con "…" para que no pase el ancho. */
function fit(doc: Doc, s: string, w: number) {
  if (doc.getTextWidth(s) <= w) return s;
  let out = s;
  while (out.length > 1 && doc.getTextWidth(out + "...") > w) out = out.slice(0, -1);
  return out.trimEnd() + "...";
}

function drawBrandText(doc: Doc, brand: Brand, x: number) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(24);
  doc.setTextColor("#ffffff");
  doc.text(fit(doc, (brand.name || "SpeedGear").toUpperCase(), 118 - x), x, 23);
  if (brand.tagline) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor("#94a3b8");
    doc.text(fit(doc, brand.tagline, 118 - x), x, 30);
  }
}

/** Isotipo: cuadrado naranja con un velocímetro (arco + aguja). */
function drawLogoMark(doc: Doc, x: number, y: number, s: number) {
  doc.setFillColor(BRAND);
  doc.roundedRect(x, y, s, s, 4, 4, "F");
  const cx = x + s / 2;
  const cy = y + s * 0.6;
  const r = s * 0.32;
  doc.setDrawColor("#ffffff");
  doc.setLineWidth(1.3);
  doc.setLineCap("round");
  const a0 = Math.PI * 0.85;
  const a1 = Math.PI * 2.15;
  const steps = 24;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  for (let i = 1; i < pts.length; i++) doc.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  const na = Math.PI * 1.75;
  doc.line(cx, cy, cx + r * 0.85 * Math.cos(na), cy + r * 0.85 * Math.sin(na));
  doc.setFillColor("#ffffff");
  doc.circle(cx, cy, 1, "F");
}
