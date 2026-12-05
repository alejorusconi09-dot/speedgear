"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createStore, errText, supabase, type Store } from "@/lib/store";
import { seedExpenses, seedParams, seedProducts } from "@/lib/seed";
import type {
  CollectionName,
  Collections,
  Expense,
  ImportLog,
  Params,
  Product,
  Sale,
} from "@/lib/types";

type Data = {
  params: Params;
  products: Product[];
  expenses: Expense[];
  sales: Sale[];
  imports: ImportLog[];
};

type Ctx = Data & {
  ready: boolean;
  error: string | null;
  /** Cambios que todavía no se pudieron guardar en la nube. */
  pending: number;
  retry: () => Promise<void>;
  mode: Store["mode"];
  save: <C extends CollectionName>(
    c: C,
    rows: Collections[C][],
  ) => Promise<void>;
  remove: (c: CollectionName, ids: string[]) => Promise<void>;
  reload: () => Promise<void>;
};

const DataCtx = createContext<Ctx | null>(null);

/**
 * Cambios sin guardar: si la nube rechaza un guardado, el cambio no se pierde.
 * Queda en esta lista (y en este navegador) hasta que se pueda guardar.
 */
type Op =
  | { kind: "save"; c: CollectionName; row: { id: string } }
  | { kind: "remove"; c: CollectionName; id: string };
const PENDING_KEY = "speedgear-pending-v1";
const opKey = (o: Op) => `${o.c}:${o.kind === "save" ? o.row.id : o.id}`;
function readPending(): Map<string, Op> {
  try {
    return new Map(
      JSON.parse(localStorage.getItem(PENDING_KEY) || "[]") as [string, Op][],
    );
  } catch {
    return new Map();
  }
}
function writePending(m: Map<string, Op>) {
  try {
    if (m.size) localStorage.setItem(PENDING_KEY, JSON.stringify([...m]));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    /* sin espacio: queda en memoria */
  }
}

/** Aplica los cambios sin guardar sobre lo que vino de la nube, para que no desaparezcan de la pantalla. */
function applyPending(
  all: Record<CollectionName, { id: string }[]>,
  ops: Iterable<Op>,
) {
  for (const o of ops) {
    const list = all[o.c] ?? (all[o.c] = []);
    const id = o.kind === "save" ? o.row.id : o.id;
    const i = list.findIndex((x) => x.id === id);
    if (o.kind === "remove") {
      if (i >= 0) list.splice(i, 1);
    } else if (i >= 0) list[i] = o.row;
    else list.push(o.row);
  }
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const storeRef = useRef<Store | null>(null);
  const [data, setData] = useState<Data>({
    params: seedParams,
    products: [],
    expenses: [],
    sales: [],
    imports: [],
  });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef<Map<string, Op>>(new Map());
  const [pending, setPending] = useState(0);
  const flushing = useRef(false);

  const queue = useCallback((ops: Op[]) => {
    for (const o of ops) pendingRef.current.set(opKey(o), o);
    writePending(pendingRef.current);
    setPending(pendingRef.current.size);
  }, []);

  /** Intenta guardar todo lo pendiente. Devuelve true si quedó todo guardado. */
  const flush = useCallback(async () => {
    const store = storeRef.current;
    if (!store || flushing.current || !pendingRef.current.size)
      return !pendingRef.current.size;
    flushing.current = true;
    try {
      // Se repite por si llegaron cambios nuevos mientras se guardaba.
      while (pendingRef.current.size) {
        const ops = [...pendingRef.current.values()];
        const saves = new Map<CollectionName, { id: string }[]>();
        const removes = new Map<CollectionName, string[]>();
        for (const o of ops) {
          if (o.kind === "save")
            saves.set(o.c, [...(saves.get(o.c) ?? []), o.row]);
          else removes.set(o.c, [...(removes.get(o.c) ?? []), o.id]);
        }
        for (const [c, rows] of saves) await store.save(c, rows as never);
        for (const [c, ids] of removes) await store.remove(c, ids);
        for (const o of ops)
          if (pendingRef.current.get(opKey(o)) === o)
            pendingRef.current.delete(opKey(o));
        writePending(pendingRef.current);
        setPending(pendingRef.current.size);
      }
      setError(null);
      return true;
    } catch (e) {
      setError(errText(e));
      return false;
    } finally {
      flushing.current = false;
    }
  }, []);

  const reload = useCallback(async () => {
    const store = storeRef.current!;
    try {
      const all = await store.loadAll();
      applyPending(
        all as Record<CollectionName, { id: string }[]>,
        pendingRef.current.values(),
      );
      // Primera vez: se cargan los productos, gastos y parámetros de tu Excel.
      if (!all.params.length && !all.products.length) {
        await store.save("params", [seedParams]);
        await store.save("products", seedProducts);
        await store.save("expenses", seedExpenses);
        all.params = [seedParams];
        all.products = seedProducts;
        all.expenses = seedExpenses;
      }
      setData({
        params: { ...seedParams, ...((all.params[0] as Params) ?? {}) },
        products: all.products as Product[],
        expenses: all.expenses as Expense[],
        sales: (all.sales as Sale[]).sort((a, b) =>
          b.date.localeCompare(a.date),
        ),
        imports: (all.imports as ImportLog[]).sort((a, b) =>
          b.date.localeCompare(a.date),
        ),
      });
      if (!pendingRef.current.size) setError(null);
    } catch (e) {
      setError(errText(e));
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    storeRef.current = createStore();
    pendingRef.current = readPending();
    setPending(pendingRef.current.size);
    reload().then(() => flush());
    const retryLater = () => {
      if (pendingRef.current.size) flush();
    };
    window.addEventListener("online", retryLater);
    window.addEventListener("focus", retryLater);
    const every = setInterval(retryLater, 30000);
    let t: ReturnType<typeof setTimeout> | undefined;
    const unsub = storeRef.current.subscribe(() => {
      clearTimeout(t);
      t = setTimeout(reload, 400);
    });
    return () => {
      clearTimeout(t);
      clearInterval(every);
      window.removeEventListener("online", retryLater);
      window.removeEventListener("focus", retryLater);
      unsub();
    };
  }, [reload, flush]);

  const save = useCallback(
    async <C extends CollectionName>(c: C, rows: Collections[C][]) => {
      // Actualización optimista para que la planilla responda al instante.
      setData((d) => {
        if (c === "params") return { ...d, params: rows[0] as Params };
        const key = c as Exclude<CollectionName, "params">;
        const list = [...(d[key] as { id: string }[])];
        for (const r of rows as { id: string }[]) {
          const i = list.findIndex((x) => x.id === r.id);
          if (i >= 0) list[i] = r;
          else list.unshift(r);
        }
        return { ...d, [key]: list };
      });
      queue(
        (rows as { id: string }[]).map((row) => ({ kind: "save", c, row })),
      );
      await flush();
    },
    [queue, flush],
  );

  const remove = useCallback(
    async (c: CollectionName, ids: string[]) => {
      setData((d) => {
        if (c === "params") return d;
        return {
          ...d,
          [c]: (d[c] as { id: string }[]).filter((x) => !ids.includes(x.id)),
        };
      });
      queue(ids.map((id) => ({ kind: "remove", c, id })));
      await flush();
    },
    [queue, flush],
  );

  const retry = useCallback(async () => {
    if (await flush()) await reload();
  }, [flush, reload]);

  const value = useMemo<Ctx>(
    () => ({
      ...data,
      ready,
      error,
      pending,
      retry,
      mode: supabase() ? "supabase" : "local",
      save,
      remove,
      reload,
    }),
    [data, ready, error, pending, retry, save, remove, reload],
  );
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

export function useData() {
  const v = useContext(DataCtx);
  if (!v) throw new Error("useData fuera de DataProvider");
  return v;
}
