"use client";

import { useEffect, useMemo, useState } from "react";
import { Link2, Copy, RefreshCw, Send, MessageCircle, KeyRound, ImagePlus, Trash2, Search, Image as ImageIcon } from "lucide-react";
import { itemRows } from "@/lib/supply/store";
import { waLink } from "@/lib/whatsapp";
import { getShopConfig, saveShopConfig, publishShop, pullShopOrders, renewShopLink, shopLink, getPhotos, setPhoto, productPhoto, SHOP_ERRORS, type ShopConfig } from "@/lib/orders/shop";
import { PageTitle, Panel, inp, btn, btnGhost } from "@/components/orders/ui";

/** «صفحة الطلب للزبائن»: the shop's public link — customers order from the stock or send links, and the orders arrive here. */
export default function ShopPage() {
  const [cfg, setCfg] = useState<ShopConfig | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = () => { const c = getShopConfig(); setCfg(c); setLink(shopLink(c)); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data is read once the page is on screen
  useEffect(() => { reload(); }, []);
  if (!cfg) return null;
  const set = (v: Partial<ShopConfig>) => { saveShopConfig(v); reload(); setMsg("غيّرت الإعدادات — اضغط «نشر الصفحة» لتصل للزبائن."); };

  async function publish() {
    setBusy(true);
    const r = await publishShop();
    setBusy(false);
    setMsg(r.ok ? "نُشرت الصفحة بالمنتجات والأسعار الحالية." : SHOP_ERRORS[r.error ?? ""] ?? `تعذّر النشر (${r.error}).`);
    reload();
  }
  async function pull() {
    setBusy(true);
    const r = await pullShopOrders();
    setBusy(false);
    setMsg(r.ok ? (r.added ? `وصل ${r.added} طلب جديد — تجده في «الطلبات».` : "لا طلبات جديدة.") : SHOP_ERRORS[r.error ?? ""] ?? `تعذّر (${r.error}).`);
    reload();
  }

  return (
    <div>
      <PageTitle icon={<Link2 />} title="صفحة الطلب للزبائن" subtitle="رابط ترسله لزبائنك (في البايو أو الستوري أو واتساب): يختار الزبون من منتجاتك المتوفرة، أو يلصق رابط منتج أو سلة من أمازون وشي إن وغيرها — فيصل الطلب هنا." />

      <Panel title="الرابط" className="mb-4" testid="shop-link">
        {link ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input readOnly value={link} dir="ltr" className={`${inp} flex-1 font-mono text-xs`} aria-label="رابط صفحة الطلب" />
              <button onClick={() => { void navigator.clipboard?.writeText(link); setMsg("نُسخ الرابط."); }} className={btnGhost}><Copy className="size-4" /> نسخ</button>
              <a href={waLink("", `اطلب من ${"متجرنا"} مباشرة: ${link}`)} target="_blank" rel="noreferrer" className={`${btnGhost} text-emerald-700`}><MessageCircle className="size-4" /> مشاركة</a>
              <a href={link} target="_blank" rel="noreferrer" className={btnGhost}>فتح</a>
            </div>
            <p className="mt-2 text-xs text-muted">آخر نشر: {cfg.published_at ? new Date(cfg.published_at).toLocaleString("en-GB") : "—"} · آخر جلب للطلبات: {cfg.pulled_at ? new Date(cfg.pulled_at).toLocaleString("en-GB") : "—"}</p>
          </>
        ) : <p className="text-sm text-muted">انشر الصفحة أول مرة ليظهر رابطها.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={publish} disabled={busy} className={btn} data-testid="shop-publish"><Send className="size-4" /> نشر الصفحة</button>
          <button onClick={pull} disabled={busy || !cfg.published_at} className={btnGhost} data-testid="shop-pull"><RefreshCw className="size-4" /> جلب الطلبات</button>
          <button onClick={() => { if (window.confirm("رابط جديد؟ يتوقف الرابط القديم بعد النشر.")) { renewShopLink(); reload(); setMsg("أُنشئ رابط جديد — انشر الصفحة ليعمل."); } }} className={btnGhost}><KeyRound className="size-4" /> رابط جديد</button>
        </div>
        {msg && <p className="mt-3 rounded-lg bg-brand-light px-3 py-2 text-sm text-brand-dark" data-testid="shop-msg">{msg}</p>}
      </Panel>

      <Panel title="ما تعرضه الصفحة">
        <div className="flex flex-col gap-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.open} onChange={(e) => set({ open: e.target.checked })} className="size-4" /> الصفحة مفتوحة لاستقبال الطلبات</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={!cfg.hideStock} onChange={(e) => set({ hideStock: !e.target.checked })} className="size-4" /> عرض منتجات المخزن بأسعارها (المتوفر فقط يُطلب)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={cfg.links} onChange={(e) => set({ links: e.target.checked })} className="size-4" /> يستطيع الزبون إرسال روابط منتجات أو سلة من المواقع</label>
          <label>سطر يظهر في الصفحة (أوقات العمل، طريقة الدفع، مدة الوصول…)
            <textarea defaultValue={cfg.note} onBlur={(e) => set({ note: e.target.value })} rows={2} className={`mt-1 ${inp}`} />
          </label>
          <p className="text-xs text-muted">اسم المتجر وهاتفه من إعدادات «محطة البيع». أجور التوصيل ونسبة العربون من إعدادات هذه المحطة. الصفحة تعمل للشركة المفعّلة برمزها والمربوطة بقاعدة بياناتها الخاصة — والطلبات تصل إلى «الطلبات» تلقائياً عند فتحها، أو بزر «جلب الطلبات».</p>
        </div>
      </Panel>
      {!cfg.hideStock && <PhotosPanel onChange={setMsg} />}
    </div>
  );
}

/** «صور المنتجات»: a photo for each product shown on the order page (made small here, sent with the next publish). */
function PhotosPanel({ onChange }: { onChange: (m: string) => void }) {
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [items, setItems] = useState<{ id: string; name: string; section: string }[]>([]);
  const [q, setQ] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data is read once the page is on screen
    setPhotos(getPhotos());
    setItems(itemRows().filter((i) => i.is_active && i.price > 0).map((i) => ({ id: i.id, name: i.name, section: i.device_name ?? "" })));
  }, []);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return items.filter((i) => (!t || i.name.toLowerCase().includes(t) || i.section.toLowerCase().includes(t)) && (!onlyMissing || !photos[i.id]));
  }, [items, photos, q, onlyMissing]);
  const have = items.filter((i) => photos[i.id]).length;

  async function pick(id: string, file?: File | null) {
    if (!file) return;
    try {
      setPhoto(id, await productPhoto(file));
      setPhotos(getPhotos());
      onChange("أُضيفت الصورة — اضغط «نشر الصفحة» لتظهر للزبائن.");
    } catch {
      onChange("تعذّرت قراءة الصورة — اختر صورة JPG أو PNG.");
    }
  }
  function remove(id: string) { setPhoto(id, null); setPhotos(getPhotos()); onChange("حُذفت الصورة — انشر الصفحة لتختفي عند الزبائن."); }

  return (
    <Panel title="صور المنتجات" icon={<ImageIcon className="size-4 text-rose-600" />} className="mt-4" testid="shop-photos"
      actions={<span className="text-xs text-muted">لها صور {have} من {items.length}</span>}>
      <p className="mb-3 text-xs text-muted">الزبون يشتري بعينه: أضف صورة لكل منتج يظهر في الصفحة. تُصغَّر الصورة هنا تلقائياً لتفتح بسرعة على الموبايل.</p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex min-w-52 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3"><Search className="size-4 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن منتج…" className="w-full bg-transparent py-2 text-sm outline-none" aria-label="بحث صور المنتجات" /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} className="size-4" /> بلا صورة فقط</label>
      </div>
      {items.length === 0 ? <p className="text-sm text-muted">لا منتجات مسعّرة في المخزن بعد.</p> : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rows.slice(0, 120).map((i) => (
            <li key={i.id} className="flex items-center gap-2 rounded-xl border border-line p-2" data-testid="photo-row">
              {photos[i.id]
                // eslint-disable-next-line @next/next/no-img-element -- a local data URL
                ? <img src={photos[i.id]} alt={i.name} className="size-14 rounded-lg border border-line object-cover" />
                : <div className="grid size-14 place-items-center rounded-lg bg-canvas text-muted"><ImageIcon className="size-5" /></div>}
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{i.name}</div><div className="truncate text-[11px] text-muted">{i.section}</div></div>
              <label className={`${btnGhost} cursor-pointer`} title="اختيار صورة"><ImagePlus className="size-4" /><input type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(i.id, e.target.files?.[0]); e.target.value = ""; }} aria-label={`صورة ${i.name}`} /></label>
              {photos[i.id] && <button onClick={() => remove(i.id)} className={`${btnGhost} text-red-600`} aria-label={`حذف صورة ${i.name}`}><Trash2 className="size-4" /></button>}
            </li>
          ))}
        </ul>
      )}
      {rows.length > 120 && <p className="mt-2 text-xs text-muted">يظهر أول 120 — ابحث للوصول للباقي.</p>}
    </Panel>
  );
}
