import { disconnect, errorResponse, getConnection, userFromRequest } from "@/lib/ml-server";

/** ¿Está conectada la cuenta de MercadoLibre? */
export async function POST(req: Request) {
  try {
    const userId = await userFromRequest(req);
    const c = await getConnection(userId);
    return Response.json({ connected: !!c, nickname: c?.nickname ?? null, mlUserId: c?.ml_user_id ?? null });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Desconectar: borra los tokens guardados. */
export async function DELETE(req: Request) {
  try {
    await disconnect(await userFromRequest(req));
    return Response.json({ connected: false });
  } catch (e) {
    return errorResponse(e);
  }
}
