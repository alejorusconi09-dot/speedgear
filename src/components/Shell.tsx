"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/store";
import { DataProvider, useData } from "./DataProvider";
import { Button } from "./ui";

const NAV = [
  { href: "/", label: "Panel general", short: "Panel", icon: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" },
  { href: "/ventas", label: "Ventas", short: "Ventas", icon: "M3 3v18h18M7 15l4-4 3 3 6-6" },
  { href: "/productos", label: "Productos y costos", short: "Productos", icon: "M3 3h18v18H3zM3 9h18M3 15h18M9 3v18" },
  { href: "/presupuestos", label: "Presupuestos", short: "Presup.", icon: "M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h5" },
  { href: "/calculadora", label: "Calculadora", short: "Calcular", icon: "M5 2h14v20H5zM8 6h8M8 11h2M14 11h2M8 15h2M14 15h2M8 19h2M14 19h2" },
  { href: "/datos", label: "Datos y MercadoLibre", short: "Datos", icon: "M12 3v12M7 10l5 5 5-5M4 21h16" },
];

function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function Status() {
  const { mode, error, ready, pending, retry } = useData();
  const ok = ready && !error;
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-5 rounded-xl bg-slate-800 p-3 flex flex-col gap-1">
      <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
        <span className={`h-2 w-2 rounded-full ${ok ? "bg-green-500" : error ? "bg-red-500" : "bg-amber-400"}`} />
        {mode === "supabase" ? "Datos en la nube" : "Modo local (este navegador)"}
      </div>
      <span className="text-xs text-slate-400 break-words">{error ? "Error: " + error : ok ? (pending ? `Guardando ${pending} cambios…` : "Todo guardado") : "Cargando…"}</span>
      {error && (
        <>
          {pending > 0 && <span className="text-xs text-amber-300">{pending} cambios sin guardar en la nube. No se pierden: quedan en este navegador y se reintenta solo.</span>}
          <button
            type="button"
            disabled={busy}
            className="mt-1 self-start rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
            onClick={async () => {
              setBusy(true);
              await retry();
              setBusy(false);
            }}
          >
            {busy ? "Reintentando…" : "Reintentar"}
          </button>
        </>
      )}
    </div>
  );
}

function Frame({ children, onLogout }: { children: React.ReactNode; onLogout?: () => void }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <div className="flex min-h-screen">
      <aside className="hidden lg:flex w-[248px] shrink-0 flex-col gap-1 bg-ink px-3.5 py-5 text-slate-200 sticky top-0 h-screen">
        <div className="flex items-center gap-2.5 px-2.5 pb-5">
          <div className="flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-brand">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 14l4-4" /><path d="M3.3 19a10 10 0 1 1 17.4 0" /></svg>
          </div>
          <div className="flex flex-col">
            <span className="font-display text-lg font-bold text-white">SpeedGear</span>
            <span className="text-xs text-slate-400">Panel del negocio</span>
          </div>
        </div>
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium ${active(n.href) ? "bg-brand text-white" : "text-slate-300 hover:bg-slate-800"}`}>
            <Icon d={n.icon} />
            {n.label}
          </Link>
        ))}
        <Status />
        {onLogout && (
          <button type="button" onClick={onLogout} className="mt-auto min-h-11 rounded-lg px-3 text-left text-sm text-slate-400 hover:bg-slate-800">
            Cerrar sesión
          </button>
        )}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="lg:hidden flex items-center justify-between bg-ink px-4 py-3 text-white">
          <span className="font-display text-lg font-bold">SpeedGear</span>
          {onLogout && (
            <button type="button" onClick={onLogout} className="min-h-11 px-2 text-sm text-slate-300">
              Salir
            </button>
          )}
        </header>
        <main className="flex-1 min-w-0 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-7 flex flex-col gap-5 max-w-[1400px] w-full">{children}</main>
      </div>
      <nav aria-label="Secciones" className="lg:hidden fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-slate-200 bg-white px-1 pb-[max(env(safe-area-inset-bottom),8px)] pt-1">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={`flex min-h-12 flex-col items-center justify-center gap-0.5 text-[11px] ${active(n.href) ? "font-semibold text-brand-ink" : "text-slate-600"}`}>
            <Icon d={n.icon} size={22} />
            {n.short}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink p-4">
      <form
        className="w-full max-w-sm rounded-2xl bg-white p-6 flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          const { error } = await supabase()!.auth.signInWithPassword({ email, password });
          if (error) setErr("Email o contraseña incorrectos.");
          setBusy(false);
        }}
      >
        <h1 className="font-display text-2xl font-bold">SpeedGear</h1>
        <p className="text-sm text-slate-600">Entrá para ver tu panel.</p>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Email
          <input className="fld" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Contraseña
          <input className="fld" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {err && <p className="text-sm text-bad">{err}</p>}
        <Button type="submit" disabled={busy}>
          {busy ? "Entrando…" : "Entrar"}
        </Button>
      </form>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const sb = supabase();
  const [session, setSession] = useState<Session | null | undefined>(sb ? undefined : null);

  useEffect(() => {
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [sb]);

  if (sb && session === undefined) return <div className="min-h-screen bg-ink" />;
  if (sb && !session) return <Login />;
  return (
    <DataProvider key={session?.user.id ?? "local"}>
      <Frame onLogout={sb ? () => sb.auth.signOut() : undefined}>{children}</Frame>
    </DataProvider>
  );
}
