"use client";

import Link from "next/link";

export function Card({ title, action, children, className = "" }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col gap-3 min-w-0 ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          {title && <h2 className="font-display text-[17px] font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "bad" }) {
  const color = tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : "";
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-1 min-w-0">
      <span className="text-[13px] text-slate-600">{label}</span>
      <span className={`num font-display text-2xl sm:text-[28px] font-bold truncate ${color}`}>{value}</span>
      {hint && <span className="text-xs text-slate-600">{hint}</span>}
    </div>
  );
}

export function PageHeader({ kicker, title, children }: { kicker?: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        {kicker && <span className="text-[13px] font-medium text-slate-600">{kicker}</span>}
        <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-tight">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-9 rounded-lg px-3.5 text-[13px] font-semibold ${o.value === value ? "bg-ink text-white" : "text-slate-700 hover:bg-slate-100"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Button({ variant = "primary", className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "dark" | "ghost" | "danger" }) {
  const v = {
    primary: "bg-brand text-white hover:bg-brand-ink",
    dark: "bg-ink text-white hover:bg-slate-800",
    ghost: "bg-white text-ink border border-slate-300 hover:bg-slate-50",
    danger: "bg-white text-bad border border-red-200 hover:bg-red-50",
  }[variant];
  return <button type="button" {...p} className={`min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50 ${v} ${className}`} />;
}

export function ChannelBadge({ channel }: { channel: "ml" | "fuera" }) {
  return channel === "ml" ? (
    <span className="inline-block rounded-full bg-ml-soft px-2 py-0.5 text-xs font-semibold text-ml-ink">MercadoLibre</span>
  ) : (
    <span className="inline-block rounded-full bg-fuera-soft px-2 py-0.5 text-xs font-semibold text-fuera-ink">Por fuera</span>
  );
}

export function Empty({ children, href, cta }: { children: React.ReactNode; href?: string; cta?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600 flex flex-col items-center gap-3">
      <span>{children}</span>
      {href && cta && (
        <Link href={href} className="font-semibold text-brand-ink hover:underline">
          {cta}
        </Link>
      )}
    </div>
  );
}

/** Input numérico que acepta "46.000", "46000" o "15 %" y guarda al salir del campo. */
export function NumCell({ value, onCommit, percent, label, className = "cell", placeholder }: { value: number | null; onCommit: (v: number | null) => void; percent?: boolean; label: string; className?: string; placeholder?: string }) {
  const shown = value == null ? "" : percent ? String(+(value * 100).toFixed(2)).replace(".", ",") : Math.round(value * 100) % 100 ? String(value).replace(".", ",") : Math.round(value).toLocaleString("es-AR");
  return (
    <input
      key={shown}
      className={className}
      defaultValue={shown}
      placeholder={placeholder}
      aria-label={label}
      inputMode="decimal"
      onBlur={(e) => {
        const raw = e.target.value.replace(/[$%\s]/g, "").replace(/\./g, "").replace(",", ".");
        if (raw === "") return value == null ? undefined : onCommit(null);
        const n = Number(raw);
        if (Number.isNaN(n)) {
          e.target.value = shown;
          return;
        }
        const v = percent ? n / 100 : n;
        if (v !== value) onCommit(v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}
