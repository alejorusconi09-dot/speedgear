import { adminDb, errorResponse, syncSales } from "@/lib/ml-server";

export const maxDuration = 60;

/** Vercel Cron (ver vercel.json): todos los días trae las ventas nuevas de cada cuenta conectada. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    const { data, error } = await adminDb().from("ml_tokens").select("user_id");
    if (error) throw error;
    const results = [];
    for (const { user_id } of data ?? []) {
      results.push(await syncSales(user_id).then((r) => ({ user_id, ...r })).catch((e) => ({ user_id, error: String(e?.message ?? e) })));
    }
    return Response.json({ results });
  } catch (e) {
    return errorResponse(e);
  }
}
