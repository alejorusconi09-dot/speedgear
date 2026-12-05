"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createStore, supabase, type Store } from "@/lib/store";
import { seedExpenses, seedParams, seedProducts } from "@/lib/seed";
import type { CollectionName, Collections, Expense, ImportLog, Params, Product, Sale } from "@/lib/types";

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
  mode: Store["mode"];
  save: <C extends CollectionName>(c: C, rows: Collections[C][]) => Promise<void>;
  remove: (c: CollectionName, ids: string[]) => Promise<void>;
  reload: () => Promise<void>;
};

const DataCtx = createContext<Ctx | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const storeRef = useRef<Store | null>(null);
  const [data, setData] = useState<Data>({ params: seedParams, products: [], expenses: [], sales: [], imports: [] });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const store = storeRef.current!;
    try {
      const all = await store.loadAll();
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
        sales: (all.sales as Sale[]).sort((a, b) => b.date.localeCompare(a.date)),
        imports: (all.imports as ImportLog[]).sort((a, b) => b.date.localeCompare(a.date)),
      });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    storeRef.current = createStore();
    reload();
    let t: ReturnType<typeof setTimeout> | undefined;
    const unsub = storeRef.current.subscribe(() => {
      clearTimeout(t);
      t = setTimeout(reload, 400);
    });
    return () => {
      clearTimeout(t);
      unsub();
    };
  }, [reload]);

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
      try {
        await storeRef.current!.save(c, rows);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        reload();
      }
    },
    [reload],
  );

  const remove = useCallback(
    async (c: CollectionName, ids: string[]) => {
      setData((d) => {
        if (c === "params") return d;
        return { ...d, [c]: (d[c] as { id: string }[]).filter((x) => !ids.includes(x.id)) };
      });
      try {
        await storeRef.current!.remove(c, ids);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        reload();
      }
    },
    [reload],
  );

  const value = useMemo<Ctx>(
    () => ({ ...data, ready, error, mode: supabase() ? "supabase" : "local", save, remove, reload }),
    [data, ready, error, save, remove, reload],
  );
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

export function useData() {
  const v = useContext(DataCtx);
  if (!v) throw new Error("useData fuera de DataProvider");
  return v;
}
