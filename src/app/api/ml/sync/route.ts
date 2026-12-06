import { errorResponse, syncSales, userFromRequest } from "@/lib/ml-server";

export const maxDuration = 60;

/** Botón "Traer ventas ahora". Body opcional: { "from": "2026-11-08" }. */
export async function POST(req: Request) {
  try {
    const userId = await userFromRequest(req);
    const body = (await req.json().catch(() => ({}))) as { from?: string };
    const from = body.from && /^\d{4}-\d{2}-\d{2}$/.test(body.from) ? body.from : undefined;
    return Response.json(await syncSales(userId, { fromDate: from }));
  } catch (e) {
    return errorResponse(e);
  }
}
