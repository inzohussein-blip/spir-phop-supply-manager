"use client";

import { useEffect, useMemo, useState } from "react";
import { ShoppingBag, Plus, Minus, Link2, Trash2, Search, Send, PackageSearch, Phone, CheckCircle2, ImageOff, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { GOVERNORATES } from "@/lib/governorates";

interface Item { id: string; name: string; section: string; price: number; stock: "ok" | "low" | "out"; img?: string }
interface Shop { open: boolean; name: string; phone: string; note: string; items: Item[]; platforms: { id: string; name: string; currency: string; country: string }[]; delivery: { home: string; homeFee: number; otherFee: number }; depositPct: number; links: boolean }
interface Tracked { id: string; total: number; status: string; ref: string | null; reason: string | null; created_at: string; n: number }

const STATUS: Record<string, string> = {
  new: "وصل الطلب — بانتظار المراجعة", taken: "قيد المراجعة", confirmed: "مؤكَّد", ordered: "طُلب من المورّد", shipped: "في الشحن",
  arrived: "وصل المستودع", ready: "جاهز للتوصيل", out: "مع المندوب", delivered: "تم التسليم", returned: "راجع", cancelled: "ملغى", rejected: "مرفوض",
};
const ERR: Record<string, string> = {
  bad_link: "الرابط غير صحيح أو انتهى — اطلب الرابط الجديد من المتجر.", closed: "المتجر لا يستقبل طلبات الآن.", too_many: "محاولات كثيرة — حاول بعد قليل.",
  bad_contact: "اكتب اسمك ورقم هاتف صحيح.", no_lines: "أضف منتجاً أو رابطاً واحداً على الأقل.", bad_url: "الرابط غير صحيح.", disabled: "صفحة الطلب غير متاحة.",
  needs_db: "المتجر لم يكمل إعداد صفحة الطلب.", unreachable: "لا اتصال — تحقّق من الإنترنت.",
};
const inp = "w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none focus:border-rose-500";
const iqd = (n: number) => `${Math.round(n).toLocaleString("en-US")} د.ع`;
const cid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

async function api(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    const r = await fetch("/api/shop", { method: "POST", headers: { "content-type": "application/json" }, cache: "no-store", body: JSON.stringify(body) });
    return (await r.json().catch(() => ({ ok: false, error: "unreachable" }))) as Record<string, unknown>;
  } catch { return { ok: false, error: "unreachable" }; }
}

/** «صفحة الطلب»: the shop's page for its customers — products in stock, links from any site, and following an order. */
export default function ShopOrderPage() {
  const [key, setKey] = useState("");
  const [shop, setShop] = useState<Shop | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"order" | "track">("order");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [links, setLinks] = useState<{ url: string; qty: number; options: string }[]>([]);
  const [cartUrl, setCartUrl] = useState("");
  const [c, setC] = useState({ name: "", phone: "", city: "", address: "", notes: "" });
  const [q, setQ] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [phone, setPhone] = useState("");
  const [tracked, setTracked] = useState<Tracked[] | null>(null);
  const [orderCid, setOrderCid] = useState("");
  /** A product's photo opened large. */
  const [zoom, setZoom] = useState<Item | null>(null);
  const photo = (i: Item) => `/api/shop?k=${encodeURIComponent(key)}&img=${encodeURIComponent(i.id)}&v=${i.img}`;
  const withPhotos = (shop?.items ?? []).some((i) => i.img);

  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("k") ?? "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address bar is read once the page is on screen
    setKey(k); setOrderCid(cid());
    try { const saved = JSON.parse(localStorage.getItem("shop.me.v1") ?? "{}"); if (saved && typeof saved === "object") { setC((x) => ({ ...x, ...saved, notes: "" })); setPhone(saved.phone ?? ""); } } catch { /* none */ }
    if (!k) { setErr("bad_link"); return; }
    void api({ op: "catalog", key: k }).then((r) => { if (r.ok) setShop(r.shop as Shop); else setErr(String(r.error ?? "unreachable")); });
  }, []);

  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (shop?.items ?? []).filter((i) => !t || i.name.toLowerCase().includes(t) || i.section.toLowerCase().includes(t));
  }, [shop, q]);
  const sections = useMemo(() => [...new Set(items.map((i) => i.section || "منتجات"))], [items]);
  const byId = useMemo(() => new Map((shop?.items ?? []).map((i) => [i.id, i])), [shop]);
  const itemsTotal = Object.entries(cart).reduce((a, [id, n]) => a + (byId.get(id)?.price ?? 0) * n, 0);
  const fee = shop ? (c.city && c.city !== shop.delivery.home ? shop.delivery.otherFee : shop.delivery.homeFee) : 0;
  const hasLinks = links.some((l) => l.url.trim()) || !!cartUrl.trim();
  const add = (id: string, d: number) => setCart((x) => { const n = Math.max(0, (x[id] ?? 0) + d); const next = { ...x, [id]: n }; if (!n) delete next[id]; return next; });

  async function send() {
    setErr("");
    setSending(true);
    const r = await api({
      op: "order", key, cid: orderCid, ...c,
      lines: Object.entries(cart).map(([itemId, qty]) => ({ itemId, qty })),
      links: links.filter((l) => l.url.trim()).map((l) => ({ url: l.url.trim(), qty: l.qty, options: l.options })),
      cartUrl: cartUrl.trim(),
    });
    setSending(false);
    if (!r.ok) { setErr(String(r.error ?? "unreachable")); return; }
    try { localStorage.setItem("shop.me.v1", JSON.stringify({ name: c.name, phone: c.phone, city: c.city, address: c.address })); } catch { /* ignore */ }
    setSent(true); setCart({}); setLinks([]); setCartUrl(""); setPhone(c.phone); setOrderCid(cid());
  }
  async function track() {
    setErr("");
    const r = await api({ op: "track", key, phone });
    if (!r.ok) { setErr(String(r.error ?? "unreachable")); return; }
    setTracked(r.orders as Tracked[]);
  }

  if (!shop) {
    return <div className="grid min-h-screen place-items-center bg-canvas p-6 text-center"><div><ShoppingBag className="mx-auto mb-3 size-10 text-rose-500" /><p className="text-muted" data-testid="shop-state">{err ? ERR[err] ?? err : "جارٍ التحميل…"}</p></div></div>;
  }
  return (
    <div className="min-h-screen bg-canvas pb-28">
      <header className="bg-gradient-to-l from-rose-600 to-pink-500 px-4 pb-6 pt-8 text-white">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center gap-3"><ShoppingBag className="size-8" /><h1 className="text-2xl font-bold" data-testid="shop-name">{shop.name || "المتجر"}</h1></div>
          {shop.note && <p className="mt-2 whitespace-pre-line text-sm text-white/90">{shop.note}</p>}
          {shop.phone && <a href={`tel:${shop.phone}`} className="mt-2 inline-flex items-center gap-1 text-sm text-white/90" dir="ltr"><Phone className="size-4" />{shop.phone}</a>}
          <div className="mt-4 flex gap-2">
            {([["order", "اطلب الآن"], ["track", "تتبّع طلبي"]] as const).map(([k, label]) => (
              <button key={k} onClick={() => { setTab(k); setErr(""); }} className={cn("rounded-full px-4 py-1.5 text-sm font-semibold", tab === k ? "bg-white text-rose-600" : "bg-white/20")}>{label}</button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl p-4">
        {tab === "track" ? (
          <section className="rounded-2xl border border-line bg-surface p-5">
            <div className="mb-3 flex items-center gap-2 font-bold"><PackageSearch className="size-5 text-rose-600" /> تتبّع طلبك برقم هاتفك</div>
            <div className="flex gap-2"><input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" placeholder="07xx xxx xxxx" className={inp} aria-label="رقم الهاتف للتتبع" /><button onClick={track} className="rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white">بحث</button></div>
            {err && <p className="mt-3 text-sm text-red-600">{ERR[err] ?? err}</p>}
            {tracked && (tracked.length === 0 ? <p className="mt-4 text-sm text-muted">لا طلبات بهذا الرقم.</p> : (
              <ul className="mt-4 flex flex-col gap-2" data-testid="shop-tracked">
                {tracked.map((o) => (
                  <li key={o.id} className="rounded-xl border border-line p-3 text-sm">
                    <div className="flex items-center gap-2"><b dir="ltr">{o.ref ?? "—"}</b><span className="text-xs text-muted">{new Date(o.created_at).toLocaleDateString("en-GB")}</span><span className="ms-auto rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">{STATUS[o.status] ?? o.status}</span></div>
                    {o.reason && <p className="mt-1 text-xs text-red-600">{o.reason}</p>}
                  </li>
                ))}
              </ul>
            ))}
          </section>
        ) : sent ? (
          <section className="rounded-2xl border border-line bg-surface p-8 text-center" data-testid="shop-sent">
            <CheckCircle2 className="mx-auto mb-3 size-12 text-emerald-500" />
            <h2 className="text-xl font-bold">وصل طلبك 🌸</h2>
            <p className="mt-2 text-sm text-muted">سيتواصل معك المتجر لتأكيد الطلب{shop.depositPct > 0 && hasLinks ? ` والعربون (${shop.depositPct}%)` : ""}. تتبّعه من «تتبّع طلبي» برقم هاتفك.</p>
            <button onClick={() => setSent(false)} className="mt-4 rounded-xl border border-line px-4 py-2 text-sm">طلب آخر</button>
          </section>
        ) : (
          <div className="flex flex-col gap-4">
            {shop.items.length > 0 && (
              <section className="rounded-2xl border border-line bg-surface p-4">
                <div className="mb-3 flex items-center gap-2 rounded-xl border border-line px-3"><Search className="size-4 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن منتج…" className="w-full bg-transparent py-2 text-sm outline-none" /></div>
                {sections.map((sec) => (
                  <div key={sec} className="mb-4">
                    <div className="mb-2 text-sm font-bold text-rose-700">{sec}</div>
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {items.filter((i) => (i.section || "منتجات") === sec).map((i) => (
                        <li key={i.id} className={cn("flex items-center gap-2 rounded-xl border border-line p-3", i.stock === "out" && "opacity-50")} data-testid="shop-item">
                          {withPhotos && (i.img
                            // eslint-disable-next-line @next/next/no-img-element -- the shop's own small photo, served from its database
                            ? <button onClick={() => setZoom(i)} className="shrink-0" aria-label={`صورة ${i.name}`}><img src={photo(i)} alt={i.name} loading="lazy" className="size-16 rounded-lg border border-line object-cover" data-testid="shop-photo" /></button>
                            : <div className="grid size-16 shrink-0 place-items-center rounded-lg bg-canvas text-muted"><ImageOff className="size-5" /></div>)}
                          <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{i.name}</div><div className="text-xs"><b className="tabular-nums">{iqd(i.price)}</b>{i.stock === "out" ? <span className="ms-2 text-red-600">نفد</span> : i.stock === "low" ? <span className="ms-2 text-amber-600">كمية قليلة</span> : null}</div></div>
                          {i.stock !== "out" && (cart[i.id] ? (
                            <div className="flex items-center gap-1"><button onClick={() => add(i.id, -1)} className="grid size-8 place-items-center rounded-lg border border-line" aria-label="أقل"><Minus className="size-4" /></button><b className="w-6 text-center tabular-nums">{cart[i.id]}</b><button onClick={() => add(i.id, 1)} className="grid size-8 place-items-center rounded-lg bg-rose-600 text-white" aria-label="أكثر"><Plus className="size-4" /></button></div>
                          ) : <button onClick={() => add(i.id, 1)} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white" data-testid="shop-add">إضافة</button>)}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            )}

            {shop.links && (
              <section className="rounded-2xl border border-line bg-surface p-4">
                <div className="mb-1 flex items-center gap-2 font-bold"><Link2 className="size-5 text-rose-600" /> اطلب من أي موقع</div>
                <p className="mb-3 text-xs text-muted">الصق رابط المنتج أو السلة من {shop.platforms.slice(0, 6).map((p) => p.name).join("، ")}{shop.platforms.length > 6 ? " وغيرها" : ""} — نسعّره لك بالدينار ونوصله لبابك.</p>
                <label className="text-sm">رابط سلة كاملة (اختياري)<input value={cartUrl} onChange={(e) => setCartUrl(e.target.value)} dir="ltr" placeholder="https://…" className={`mt-1 ${inp}`} aria-label="رابط السلة" /></label>
                <div className="mt-3 flex flex-col gap-2">
                  {links.map((l, i) => (
                    <div key={i} className="grid gap-2 rounded-xl border border-line p-2 sm:grid-cols-[1fr_120px_70px_auto]">
                      <input value={l.url} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} dir="ltr" placeholder="رابط المنتج https://…" className={inp} aria-label={`رابط المنتج ${i + 1}`} />
                      <input value={l.options} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, options: e.target.value } : x)))} placeholder="اللون / المقاس" className={inp} />
                      <input value={l.qty} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))} inputMode="numeric" className={inp} aria-label="العدد" />
                      <button onClick={() => setLinks(links.filter((_, j) => j !== i))} className="grid place-items-center text-red-600" aria-label="حذف"><Trash2 className="size-4" /></button>
                    </div>
                  ))}
                  <button onClick={() => setLinks([...links, { url: "", qty: 1, options: "" }])} className="inline-flex w-fit items-center gap-1 rounded-xl border border-dashed border-rose-400 px-3 py-2 text-sm text-rose-700" data-testid="shop-add-link"><Plus className="size-4" /> رابط منتج</button>
                </div>
              </section>
            )}

            <section className="rounded-2xl border border-line bg-surface p-4">
              <div className="mb-3 font-bold">معلوماتك</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} placeholder="الاسم *" className={inp} aria-label="الاسم" />
                <input value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} placeholder="رقم الهاتف *" dir="ltr" inputMode="tel" className={inp} aria-label="الهاتف" />
                <select value={c.city} onChange={(e) => setC({ ...c, city: e.target.value })} className={inp} aria-label="المحافظة"><option value="">المحافظة</option>{GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}</select>
                <input value={c.address} onChange={(e) => setC({ ...c, address: e.target.value })} placeholder="العنوان (المنطقة، أقرب نقطة دالة)" className={inp} aria-label="العنوان" />
                <textarea value={c.notes} onChange={(e) => setC({ ...c, notes: e.target.value })} placeholder="ملاحظات" rows={2} className={`${inp} sm:col-span-2`} aria-label="ملاحظات" />
              </div>
            </section>
          </div>
        )}
      </main>

      {zoom && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={() => setZoom(null)}>
          <div className="max-w-md rounded-2xl bg-surface p-3" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the shop's own photo */}
            <img src={photo(zoom)} alt={zoom.name} className="w-full rounded-xl" />
            <div className="mt-2 flex items-center gap-2"><b className="flex-1 text-sm">{zoom.name}</b><span className="text-sm tabular-nums">{iqd(zoom.price)}</span><button onClick={() => setZoom(null)} aria-label="إغلاق" className="grid size-8 place-items-center rounded-lg border border-line"><X className="size-4" /></button></div>
          </div>
        </div>
      )}

      {tab === "order" && !sent && (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <div className="min-w-0 flex-1 text-sm">
              <div>المنتجات: <b className="tabular-nums" data-testid="shop-total">{iqd(itemsTotal)}</b>{hasLinks && <span className="text-xs text-muted"> + الروابط (تُسعَّر)</span>}</div>
              <div className="text-xs text-muted">التوصيل: {iqd(fee)}</div>
              {err && <div className="text-xs text-red-600" data-testid="shop-error">{ERR[err] ?? err}</div>}
            </div>
            <button onClick={send} disabled={sending || (!Object.keys(cart).length && !hasLinks)} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-50" data-testid="shop-send"><Send className="size-4" /> إرسال الطلب</button>
          </div>
        </div>
      )}
    </div>
  );
}
