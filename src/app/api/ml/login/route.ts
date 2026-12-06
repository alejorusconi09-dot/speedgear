import { authorizeUrl, errorResponse, userFromRequest } from "@/lib/ml-server";

/** Devuelve el link para autorizar la app en MercadoLibre. */
export async function POST(req: Request) {
  try {
    const userId = await userFromRequest(req);
    return Response.json({ url: authorizeUrl(req, userId) });
  } catch (e) {
    return errorResponse(e);
  }
}
