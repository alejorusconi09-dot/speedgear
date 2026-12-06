import type { NextRequest } from "next/server";
import { connect, readState, syncSales } from "@/lib/ml-server";

/** MercadoLibre vuelve acá después de que autorizás la app. */
export async function GET(req: NextRequest) {
  const back = (q: string) => Response.redirect(new URL(`/datos?ml=${q}`, req.url), 302);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (!code || !state) return back("cancelado");
  try {
    const userId = readState(state);
    await connect(req, code, userId);
    // Primera carga: últimos 60 días (o desde la última venta que ya tenías).
    await syncSales(userId).catch(() => undefined);
    return back("ok");
  } catch (e) {
    return back("error&msg=" + encodeURIComponent(e instanceof Error ? e.message : String(e)));
  }
}
