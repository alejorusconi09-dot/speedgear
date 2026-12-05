"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CollectionName, Collections } from "./types";

/**
 * Almacenamiento de datos.
 * - Con NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY: todo se guarda en Supabase
 *   (tabla `records`, ver supabase/schema.sql), con login y actualización en tiempo real.
 * - Sin esas variables: modo local, los datos quedan en este navegador (útil para probar).
 */

export type Row<C extends CollectionName = CollectionName> = Collections[C];

export interface Store {
  mode: "supabase" | "local";
  loadAll(): Promise<Record<CollectionName, Row[]>>;
  save<C extends CollectionName>(collection: C, rows: Collections[C][]): Promise<void>;
  remove(collection: CollectionName, ids: string[]): Promise<void>;
  subscribe(onChange: () => void): () => void;
}

const COLLECTIONS: CollectionName[] = ["params", "products", "expenses", "sales", "imports"];
const empty = () => Object.fromEntries(COLLECTIONS.map((c) => [c, []])) as unknown as Record<CollectionName, Row[]>;

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  if (!client) client = createBrowserClient(url, key);
  return client;
}

class LocalStore implements Store {
  mode = "local" as const;
  private key = "speedgear-data-v1";
  private read(): Record<CollectionName, Row[]> {
    try {
      return { ...empty(), ...JSON.parse(localStorage.getItem(this.key) || "{}") };
    } catch {
      return empty();
    }
  }
  private write(d: Record<CollectionName, Row[]>) {
    localStorage.setItem(this.key, JSON.stringify(d));
    window.dispatchEvent(new Event("speedgear-local-change"));
  }
  async loadAll() {
    return this.read();
  }
  async save<C extends CollectionName>(collection: C, rows: Collections[C][]) {
    const d = this.read();
    const list = d[collection] as Row[];
    for (const r of rows) {
      const i = list.findIndex((x) => x.id === r.id);
      if (i >= 0) list[i] = r;
      else list.push(r);
    }
    this.write(d);
  }
  async remove(collection: CollectionName, ids: string[]) {
    const d = this.read();
    d[collection] = (d[collection] as Row[]).filter((x) => !ids.includes(x.id));
    this.write(d);
  }
  subscribe(onChange: () => void) {
    const h = (e: Event) => {
      if (e.type === "storage" || e.type === "speedgear-local-change") onChange();
    };
    window.addEventListener("storage", h);
    return () => window.removeEventListener("storage", h);
  }
}

/** Convierte cualquier error (incluidos los de Supabase, que no son Error) en un texto legible. */
export function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object") {
    const o = e as Record<string, unknown>;
    const parts = [o.message, o.details, o.hint].filter((x) => typeof x === "string" && x) as string[];
    if (o.code) parts.push(`(código ${o.code})`);
    if (parts.length) return parts.join(" · ");
    try {
      return JSON.stringify(e);
    } catch {
      /* sigue abajo */
    }
  }
  return String(e);
}

/** Saca filas repetidas (mismo id): Postgres rechaza un upsert que toca la misma fila dos veces. */
function uniqueById<T extends { id: string }>(rows: T[]): T[] {
  return [...new Map(rows.map((r) => [r.id, r])).values()];
}

class SupabaseStore implements Store {
  mode = "supabase" as const;
  constructor(private sb: SupabaseClient) {}
  /** Si falla (p. ej. la sesión venció con la pestaña abierta mucho tiempo), renueva la sesión y prueba una vez más. */
  private async run(op: () => PromiseLike<{ error: unknown }>) {
    let { error } = await op();
    if (error) {
      await this.sb.auth.refreshSession().catch(() => undefined);
      ({ error } = await op());
    }
    if (error) throw new Error(errText(error));
  }
  async loadAll() {
    const out = empty();
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await this.sb
        .from("records")
        .select("collection,data")
        .order("id")
        .range(from, from + pageSize - 1);
      if (error) throw new Error(errText(error));
      for (const r of data ?? []) {
        const c = r.collection as CollectionName;
        if (out[c]) out[c].push(r.data as Row);
      }
      if (!data || data.length < pageSize) break;
    }
    return out;
  }
  async save<C extends CollectionName>(collection: C, rows: Collections[C][]) {
    const list = uniqueById(rows as { id: string }[]);
    for (let i = 0; i < list.length; i += 500) {
      const chunk = list.slice(i, i + 500).map((r) => ({ collection, id: r.id, data: r }));
      await this.run(() => this.sb.from("records").upsert(chunk, { onConflict: "user_id,collection,id" }));
    }
  }
  async remove(collection: CollectionName, ids: string[]) {
    await this.run(() => this.sb.from("records").delete().eq("collection", collection).in("id", ids));
  }
  subscribe(onChange: () => void) {
    const ch = this.sb
      .channel("records-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "records" }, () => onChange())
      .subscribe();
    return () => {
      this.sb.removeChannel(ch);
    };
  }
}

export function createStore(): Store {
  const sb = supabase();
  return sb ? new SupabaseStore(sb) : new LocalStore();
}
