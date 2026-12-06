import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { productCost } from "./calc";
import { seedParams } from "./seed";
import type { ImportLog, Params, Product, Sale } from "./types";

/**
 * Conexión con la API de MercadoLibre (solo servidor).
 * Variables de entorno en Vercel:
 *   ML_CLIENT_ID, ML_CLIENT_SECRET          → de developers.mercadolibre.com.ar
 *   SUPABASE_SERVICE_ROLE_KEY               → Supabase › Project Settings › API (secreta)
 *   NEXT_PUBLIC_SUPABASE_URL                → ya cargada
 *   ML_REDIRECT_URI (opcional)              → por defecto https://<dominio>/api/ml/callback
 *   CRON_SECRET (opcional)                  → protege /api/ml/cron (Vercel lo manda solo)
 */

const mlIds = (s: string) => (s || "").toUpperCase().split(/[\s,;]+/).filter(Boolean);

const API = "https://api.mercadolibre.com";
const AUTH = "https://auth.mercadolibre.com.ar/authorization";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new HttpError(500, `Falta la variable de entorno ${name} en Vercel.`);
  return v;
}

let admin: SupabaseClient | null = null;
export function adminDb(): SupabaseClient {
  if (!admin) {
    admin = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

/** Usuario de la app a partir del token de sesión de Supabase que manda el navegador. */
export async function userFromRequest(req: Request): Promise<string> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Tenés que entrar con tu usuario.");
  const { data, error } = await adminDb().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Tu sesión venció. Volvé a entrar.");
  return data.user.id;
}

export function redirectUri(req: Request): string {
  return process.env.ML_REDIRECT_URI || new URL("/api/ml/callback", req.url).toString();
}

/* ---------- state firmado (evita que alguien conecte su cuenta a tu usuario) ---------- */

const sign = (s: string) => createHmac("sha256", env("ML_CLIENT_SECRET")).update(s).digest("base64url");

export function makeState(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, n: randomBytes(8).toString("hex"), t: Date.now() })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readState(state: string): string {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) throw new HttpError(400, "Pedido inválido.");
  const a = Buffer.from(sign(payload));
  const b = Buffer.from(sig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(400, "Pedido inválido.");
  const { u, t } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u: string; t: number };
  if (Date.now() - t > 15 * 60_000) throw new HttpError(400, "El pedido venció. Probá conectar de nuevo.");
  return u;
}

export function authorizeUrl(req: Request, userId: string): string {
  const u = new URL(AUTH);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", env("ML_CLIENT_ID"));
  u.searchParams.set("redirect_uri", redirectUri(req));
  u.searchParams.set("state", makeState(userId));
  return u.toString();
}

/* ---------- tokens ---------- */

type TokenResponse = { access_token: string; refresh_token: string; expires_in: number; user_id: number };

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ client_id: env("ML_CLIENT_ID"), client_secret: env("ML_CLIENT_SECRET"), ...body }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `MercadoLibre rechazó el token: ${json.message || json.error || res.status}`);
  return json as TokenResponse;
}

async function saveTokens(userId: string, t: TokenResponse, nickname?: string) {
  const row: Record<string, unknown> = {
    user_id: userId,
    ml_user_id: t.user_id,
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: new Date(Date.now() + (t.expires_in - 60) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (nickname !== undefined) row.nickname = nickname;
  const { error } = await adminDb().from("ml_tokens").upsert(row, { onConflict: "user_id" });
  if (error) throw new HttpError(500, `No pude guardar la conexión: ${error.message}`);
}

export async function connect(req: Request, code: string, userId: string) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(req) });
  const me = await fetch(`${API}/users/me`, { headers: { authorization: `Bearer ${t.access_token}` } }).then((r) => r.json());
  await saveTokens(userId, t, me?.nickname ?? "");
}

type TokenRow = { user_id: string; ml_user_id: number; nickname: string | null; access_token: string; refresh_token: string; expires_at: string };

export async function getConnection(userId: string): Promise<TokenRow | null> {
  const { data, error } = await adminDb().from("ml_tokens").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  return data as TokenRow | null;
}

export async function disconnect(userId: string) {
  await adminDb().from("ml_tokens").delete().eq("user_id", userId);
}

/** Token vigente: si está por vencer (dura 6 horas), lo renueva y guarda el nuevo refresh token (se usa una sola vez). */
async function accessToken(row: TokenRow): Promise<string> {
  if (new Date(row.expires_at).getTime() > Date.now() + 5 * 60_000) return row.access_token;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: row.refresh_token });
  await saveTokens(row.user_id, t);
  return t.access_token;
}

async function mlGet<T>(token: string, path: string, extraHeaders: Record<string, string> = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}`, ...extraHeaders }, cache: "no-store" });
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new HttpError(502, `MercadoLibre respondió ${res.status} en ${path.split("?")[0]}`);
    return (await res.json()) as T;
  }
}

/* ---------- sincronizar ventas ---------- */

type MlOrder = {
  id: number;
  date_created: string;
  status: string;
  pack_id: number | null;
  shipping?: { id: number | null } | null;
  order_items: { item: { id: string; title: string }; quantity: number; unit_price: number; sale_fee?: number }[];
};

type Shipment = { cost: number; province: string };

async function shipmentInfo(token: string, id: number): Promise<Shipment> {
  const [costs, ship] = await Promise.all([
    mlGet<{ senders?: { cost?: number }[] }>(token, `/shipments/${id}/costs`, { "x-format-new": "true" }).catch(() => null),
    mlGet<Record<string, unknown>>(token, `/shipments/${id}`, { "x-format-new": "true" }).catch(() => null),
  ]);
  const cost = Math.max(0, Number(costs?.senders?.[0]?.cost) || 0);
  // Formato nuevo: destination.shipping_address.state.name · formato viejo: receiver_address.state.name
  const s = ship as { destination?: { shipping_address?: { state?: { name?: string } } }; receiver_address?: { state?: { name?: string } } } | null;
  const province = s?.destination?.shipping_address?.state?.name ?? s?.receiver_address?.state?.name ?? "";
  return { cost, province };
}

async function loadUserData(userId: string) {
  const { data, error } = await adminDb()
    .from("records")
    .select("collection,id,data")
    .eq("user_id", userId)
    .in("collection", ["params", "products", "sales"]);
  if (error) throw new HttpError(500, error.message);
  const rows = data ?? [];
  const params = (rows.find((r) => r.collection === "params")?.data as Params | undefined) ?? seedParams;
  const products = rows.filter((r) => r.collection === "products").map((r) => r.data as Product);
  const sales = rows.filter((r) => r.collection === "sales").map((r) => r.data as Sale);
  return { params, products, sales };
}

export type SyncResult = { added: number; skipped: number; cancelled: number; unmatched: number; from: string; nickname: string | null };

/** Trae las órdenes de ML desde `fromDate` (YYYY-MM-DD) y agrega las ventas que todavía no están en la app. */
export async function syncSales(userId: string, opts: { fromDate?: string } = {}): Promise<SyncResult> {
  const conn = await getConnection(userId);
  if (!conn) throw new HttpError(400, "Tu cuenta de MercadoLibre no está conectada.");
  const token = await accessToken(conn);
  const { params, products, sales } = await loadUserData(userId);

  const mlSales = sales.filter((s) => s.channel === "ml");
  const lastDate = mlSales.reduce((a, s) => (s.date > a ? s.date : a), "");
  const back = (d: string, days: number) => new Date(new Date(d + "T12:00:00-03:00").getTime() - days * 86400_000).toISOString().slice(0, 10);
  const todayAr = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const from = opts.fromDate ?? (lastDate ? back(lastDate, 3) : back(todayAr, 60));

  const existingIds = new Set(sales.map((s) => s.id));
  const existingOrders = new Set(sales.map((s) => s.mlOrderId).filter(Boolean) as string[]);
  const packOrders = new Set(sales.map((s) => s.status.match(/paquete #(\d+)/)?.[1]).filter(Boolean) as string[]);
  const byItem = new Map(products.flatMap((p) => mlIds(p.mlItemId).map((id) => [id, p] as const)));

  // 1) Órdenes (de a 50).
  const orders: MlOrder[] = [];
  for (let offset = 0; offset < 5000; offset += 50) {
    const q = new URLSearchParams({
      seller: String(conn.ml_user_id),
      "order.date_created.from": `${from}T00:00:00.000-03:00`,
      sort: "date_asc",
      limit: "50",
      offset: String(offset),
    });
    const page = await mlGet<{ results: MlOrder[]; paging: { total: number } }>(token, `/orders/search?${q}`);
    orders.push(...page.results);
    if (page.results.length < 50 || offset + 50 >= page.paging.total) break;
  }

  let cancelled = 0;
  let skipped = 0;
  const fresh = orders.filter((o) => {
    if (o.status === "cancelled" || o.status === "invalid") {
      cancelled++;
      return false;
    }
    if (o.status !== "paid" && o.status !== "partially_refunded") {
      skipped++; // pendiente de pago, etc.: se trae en la próxima
      return false;
    }
    const id = String(o.id);
    if (existingOrders.has(id) || (o.pack_id && (existingOrders.has(String(o.pack_id)) || packOrders.has(String(o.pack_id))))) {
      skipped++;
      return false;
    }
    return true;
  });

  // 2) Envío a tu cargo y provincia: un envío puede cubrir varias órdenes (paquete) → se reparte por monto.
  const shipIds = [...new Set(fresh.map((o) => o.shipping?.id).filter(Boolean) as number[])];
  const ships = new Map<number, Shipment>();
  for (let i = 0; i < shipIds.length; i += 5) {
    const chunk = shipIds.slice(i, i + 5);
    const res = await Promise.all(chunk.map((id) => shipmentInfo(token, id)));
    chunk.forEach((id, k) => ships.set(id, res[k]));
  }
  const amount = (o: MlOrder) => o.order_items.reduce((a, it) => a + it.unit_price * it.quantity, 0);
  const shipTotal = new Map<number, number>();
  for (const o of fresh) if (o.shipping?.id) shipTotal.set(o.shipping.id, (shipTotal.get(o.shipping.id) ?? 0) + amount(o));

  // 3) Ventas con el mismo formato que el Excel (id ml-<orden>-<MLA>), así no se duplican.
  const out: Sale[] = [];
  let unmatched = 0;
  for (const o of fresh) {
    const ship = o.shipping?.id ? ships.get(o.shipping.id) : undefined;
    const orderAmount = amount(o);
    const orderShip = ship && o.shipping?.id ? ship.cost * (orderAmount / (shipTotal.get(o.shipping.id) || orderAmount || 1)) : 0;
    for (const it of o.order_items) {
      const itemId = (it.item.id || "").toUpperCase();
      const id = `ml-${o.id}${itemId ? "-" + itemId : ""}`;
      if (existingIds.has(id)) continue;
      const product = byItem.get(itemId) ?? null;
      if (!product) unmatched++;
      const income = it.unit_price * it.quantity;
      const share = orderAmount ? income / orderAmount : 1;
      out.push({
        id,
        date: o.date_created.slice(0, 10),
        productId: product?.id ?? null,
        productName: product?.name ?? (it.item.title || itemId || "Sin título"),
        channel: "ml",
        qty: it.quantity,
        total: income,
        cost: product ? productCost(product, params).total * it.quantity : 0,
        mlFees: (it.sale_fee ?? 0) * it.quantity,
        shipping: orderShip * share,
        ads: 0,
        payment: "MercadoLibre",
        mlOrderId: String(o.id),
        mlItemId: itemId,
        province: ship?.province ?? "",
        taxes: 0,
        bonus: 0,
        status: o.pack_id ? `Pagada (paquete #${o.pack_id})` : o.status === "partially_refunded" ? "Reembolso parcial" : "Pagada",
        source: "api",
        note: product && it.item.title ? it.item.title : "",
      });
    }
  }

  // 4) Guardar.
  const db = adminDb();
  for (let i = 0; i < out.length; i += 500) {
    const chunk = out.slice(i, i + 500).map((s) => ({ user_id: userId, collection: "sales", id: s.id, data: s }));
    const { error } = await db.from("records").upsert(chunk, { onConflict: "user_id,collection,id", ignoreDuplicates: true });
    if (error) throw new HttpError(500, `No pude guardar las ventas: ${error.message}`);
  }
  if (out.length) {
    const log: ImportLog = {
      id: `ml-sync-${Date.now()}`,
      filename: "MercadoLibre (conexión automática)",
      kind: "API de MercadoLibre",
      rows: orders.length,
      added: out.length,
      skipped: skipped + cancelled,
      date: todayAr,
    };
    await db.from("records").upsert({ user_id: userId, collection: "imports", id: log.id, data: log }, { onConflict: "user_id,collection,id" });
  }
  return { added: out.length, skipped, cancelled, unmatched, from, nickname: conn.nickname };
}

export function errorResponse(e: unknown) {
  const status = e instanceof HttpError ? e.status : 500;
  return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status });
}
