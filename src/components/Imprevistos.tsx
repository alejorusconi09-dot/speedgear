"use client";

import { useState } from "react";
import { useData } from "./DataProvider";
import { Button, Card, Empty } from "./ui";
import {
  formatDate,
  money,
  newId,
  today,
  unexpectedIn,
  unexpectedReserve,
} from "@/lib/calc";

const CATEGORIES = [
  "Impresora / repuestos",
  "Electricista",
  "Service / mantenimiento",
  "Herramientas",
  "Otro",
];

/** Gastos imprevistos reales del período, comparados con la reserva que tenés en gastos fijos. */
export function Imprevistos({
  from,
  to,
  months,
  title,
}: {
  from: string;
  to: string;
  months: number;
  title: string;
}) {
  const { expenses, save, remove } = useData();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    date: today(),
    name: "",
    category: CATEGORIES[0],
    amount: "",
  });
  const list = unexpectedIn(expenses, from, to).sort((a, b) =>
    b.date!.localeCompare(a.date!),
  );
  const spent = list.reduce((a, e) => a + e.amount, 0);
  const reserve = unexpectedReserve(expenses) * months;
  const over = Math.max(0, spent - reserve);
  const used = reserve ? Math.min(1, spent / reserve) : spent ? 1 : 0;
  const n = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;

  return (
    <Card
      title={title}
      action={
        <Button variant="ghost" onClick={() => setOpen((o) => !o)}>
          {open ? "Cerrar" : "+ Agregar imprevisto"}
        </Button>
      }
    >
      {reserve > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap justify-between gap-2 text-[13px] num">
            <span>
              Gastaste <strong>{money(spent)}</strong> de tu reserva de{" "}
              {money(reserve)}
            </span>
            <span
              className={over ? "font-semibold text-bad" : "text-slate-600"}
            >
              {over
                ? `Te pasaste ${money(over)} (se resta de la ganancia)`
                : `Te quedan ${money(reserve - spent)}`}
            </span>
          </div>
          <div
            className="h-2.5 rounded-full bg-slate-100"
            role="progressbar"
            aria-valuenow={Math.round(used * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Reserva para imprevistos usada"
          >
            <div
              className={`h-full rounded-full ${over ? "bg-bad" : "bg-brand"}`}
              style={{ width: `${used * 100}%` }}
            />
          </div>
        </div>
      )}
      {open && (
        <form
          className="grid gap-2.5 rounded-xl bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-5 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            await save("expenses", [
              {
                id: newId(),
                name: f.name.trim(),
                amount: n(f.amount),
                type: "Negocio",
                note: "",
                date: f.date,
                category: f.category,
              },
            ]);
            setF({
              date: today(),
              name: "",
              category: CATEGORIES[0],
              amount: "",
            });
            setOpen(false);
          }}
        >
          <label className="flex flex-col gap-1 text-[13px] font-medium">
            Fecha
            <input
              className="fld"
              type="date"
              required
              value={f.date}
              onChange={(e) => setF({ ...f, date: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium lg:col-span-2">
            Qué fue
            <input
              className="fld"
              required
              placeholder="Ej: hotend nuevo de la Ender"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">
            Tipo
            <select
              className="fld"
              value={f.category}
              onChange={(e) => setF({ ...f, category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium">
            Monto
            <input
              className="fld num"
              inputMode="decimal"
              required
              value={f.amount}
              onChange={(e) => setF({ ...f, amount: e.target.value })}
            />
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-5">
            <Button variant="dark" type="submit">
              Guardar imprevisto
            </Button>
          </div>
        </form>
      )}
      {list.length === 0 ? (
        <Empty>No tuviste imprevistos en este período.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-600">
                <th className="px-1 py-2 font-medium">Fecha</th>
                <th className="px-1 py-2 font-medium">Qué fue</th>
                <th className="px-1 py-2 font-medium">Tipo</th>
                <th className="px-1 py-2 text-right font-medium">Monto</th>
                <th className="px-1 py-2">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id} className="border-b border-slate-100">
                  <td className="num px-1 py-2 whitespace-nowrap">
                    {formatDate(e.date!)}
                  </td>
                  <td className="px-1 py-2">{e.name}</td>
                  <td className="px-1 py-2 text-slate-600">{e.category}</td>
                  <td className="num px-1 py-2 text-right font-semibold">
                    {money(e.amount)}
                  </td>
                  <td className="px-1 py-2 text-right">
                    <button
                      type="button"
                      className="min-h-9 px-2 text-slate-500 hover:text-bad"
                      onClick={() =>
                        window.confirm(`¿Borrar "${e.name}"?`) &&
                        remove("expenses", [e.id])
                      }
                    >
                      Borrar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[12px] text-slate-500">
        Tu reserva mensual son los gastos fijos de &quot;Gastos
        imprevistos&quot; y &quot;Gastos de máquinas y arreglos&quot;, que ya se
        restan todos los meses. Solo si te pasás de la reserva, la diferencia se
        resta de la ganancia.
      </p>
    </Card>
  );
}
