"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { stageOf, flowOf, ratesAge, RATES_OLD_DAYS, type Order, type OrderStatus, type OrdersSettings } from "@/lib/orders/store";

export const inp = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand";
export const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50";
export const btnGhost = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm hover:bg-canvas disabled:opacity-50";
export const iqd = (n: number) => `${Math.round(n || 0).toLocaleString("en-US")} د.ع`;

export function Panel({ title, icon, children, actions, className, testid }: { title?: ReactNode; icon?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string; testid?: string }) {
  return (
    <section className={cn("rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]", className)} data-testid={testid}>
      {(title || actions) && <div className="mb-3 flex flex-wrap items-center gap-2"><div className="flex items-center gap-2 font-bold">{icon}{title}</div><div className="ms-auto flex flex-wrap gap-2">{actions}</div></div>}
      {children}
    </section>
  );
}

export function PageTitle({ icon, title, subtitle, actions }: { icon: ReactNode; title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start gap-3">
      <div className="grid size-11 place-items-center rounded-xl bg-rose-600 text-white [&>svg]:size-6">{icon}</div>
      <div className="min-w-0 flex-1"><h1 className="text-2xl font-bold">{title}</h1>{subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StageBadge({ status }: { status: OrderStatus }) {
  const s = stageOf(status);
  return <span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", s.tone)} title={s.hint} data-testid="order-stage">{s.label}</span>;
}

/** The order's way, stage by stage: done, here, still ahead. */
export function StageBar({ order }: { order: Pick<Order, "status" | "source"> }) {
  const flow = flowOf(order.source);
  const at = flow.indexOf(order.status);
  const stopped = order.status === "returned" || order.status === "cancelled";
  return (
    <ol className="flex flex-wrap items-center gap-1 text-xs" data-testid="stage-bar">
      {flow.map((id, i) => {
        const s = stageOf(id);
        const done = !stopped && at >= 0 && i < at, here = !stopped && i === at;
        return (
          <li key={id} className="flex items-center gap-1">
            <span className={cn("rounded-full px-2 py-1", here ? `${s.tone} font-bold ring-2 ring-current/30` : done ? "bg-brand-light text-brand-dark" : "bg-canvas text-muted")}>{done ? "✓ " : ""}{s.label}</span>
            {i < flow.length - 1 && <span className="text-muted">←</span>}
          </li>
        );
      })}
      {stopped && <li><StageBadge status={order.status} /></li>}
    </ol>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="text-xs text-muted">{label}</div>
      <div className={cn("mt-1 text-xl font-bold tabular-nums", tone)}>{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted">{hint}</div>}
    </div>
  );
}

/** The dollar's rate the prices use, and a warning when it was not updated for days. */
export function RatesNote({ s }: { s: Pick<OrdersSettings, "rates" | "rates_at"> }) {
  const age = ratesAge(s);
  const old = age == null || age >= RATES_OLD_DAYS;
  return (
    <p className={cn("mb-4 rounded-lg px-3 py-2 text-xs", old ? "bg-amber-50 text-amber-900" : "bg-canvas text-muted")} data-testid="rates-note">
      سعر الدولار في التسعير: <b className="tabular-nums">{(s.rates.USD ?? 0).toLocaleString("en-US")}</b> د.ع
      {age == null ? " — لم تحفظ سعرك بعد (هذا سعر تقريبي)." : old ? ` — آخر تحديث قبل ${age} يوم، والسعر عند التجار يتغيّر يومياً.` : ` — حُدّث ${age === 0 ? "اليوم" : `قبل ${age} يوم`}.`}
      {old && <> <a href="/orders/platforms" className="font-semibold underline">حدّثه الآن</a></>}
    </p>
  );
}
