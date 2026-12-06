"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useData } from "@/components/DataProvider";
import { Button, Card } from "@/components/ui";
import { supabase } from "@/lib/store";

type Status = { connected: boolean; nickname: string | null };
type SyncResult = { added: number; skipped: number; cancelled: number; unmatched: number; from: string };

async function call<T>(path: string, method = "POST", body?: object): Promise<T> {
  const { data } = (await supabase()?.auth.getSession()) ?? { data: { session: null } };
  const res = await fetch(path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
  return json as T;
}

/** Tarjeta de Datos: conectar la cuenta de MercadoLibre y traer las ventas solas. */
export function MlConnect() {
  const { mode, reload } = useData();
  const search = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(() => {
    const ml = search.get("ml");
    if (ml === "ok") return { ok: true, text: "¡Listo! Tu cuenta quedó conectada y ya se trajeron las ventas de los últimos 60 días." };
    if (ml === "error") return { ok: false, text: search.get("msg") || "No se pudo conectar." };
    if (ml === "cancelado") return { ok: false, text: "Cancelaste la conexión en MercadoLibre." };
    return null;
  });

  const refresh = useCallback(() => {
    call<Status>("/api/ml/status").then(setStatus).catch((e) => setMsg({ ok: false, text: e.message }));
  }, []);
  useEffect(() => {
    if (mode === "supabase") refresh();
  }, [mode, refresh]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const connect = () => run(async () => {
    const { url } = await call<{ url: string }>("/api/ml/login");
    window.location.href = url;
  });
  const sync = () => run(async () => {
    const r = await call<SyncResult>("/api/ml/sync");
    await reload();
    const extra = [r.skipped && `${r.skipped} ya estaban o están pendientes`, r.cancelled && `${r.cancelled} canceladas`, r.unmatched && `${r.unmatched} sin producto asociado (cargá el MLA en Productos)`].filter(Boolean).join(" · ");
    setMsg({ ok: true, text: `Se agregaron ${r.added} ventas desde el ${r.from.split("-").reverse().join("/")}.${extra ? " " + extra + "." : ""}` });
  });
  const disconnect = () => run(async () => {
    await call("/api/ml/status", "DELETE");
    setStatus({ connected: false, nickname: null });
  });

  const badge = status?.connected
    ? <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-good">Conectada</span>
    : <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">Sin conectar</span>;

  return (
    <Card title="Conexión con MercadoLibre" action={mode === "supabase" ? badge : undefined}>
      {mode !== "supabase" ? (
        <p className="text-sm text-slate-700">Funciona en la app publicada (con tu usuario). En modo de prueba no se puede conectar.</p>
      ) : status?.connected ? (
        <>
          <p className="text-sm text-slate-700">
            Cuenta <strong>{status.nickname || "de MercadoLibre"}</strong>. Todos los días a las 6 de la mañana entran solas las ventas nuevas, con la comisión y el envío reales.
            Los impuestos y percepciones de cada venta se suman con la factura de ML del cierre.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="dark" disabled={busy} onClick={sync}>{busy ? "Trayendo…" : "Traer ventas ahora"}</Button>
            <Button variant="ghost" disabled={busy} onClick={disconnect}>Desconectar</Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-700">Conectá tu cuenta y las ventas entran solas, sin bajar el Excel. Te va a pedir que entres a MercadoLibre y autorices la app.</p>
          <Button variant="dark" disabled={busy || !status} onClick={connect}>{busy ? "Abriendo MercadoLibre…" : "Conectar con MercadoLibre"}</Button>
        </>
      )}
      {msg && <p className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-green-50 text-good" : "bg-red-50 text-bad"}`}>{msg.text}</p>}
    </Card>
  );
}
