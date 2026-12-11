"use client";

import { useEffect, useState } from "react";
import { Link2, Copy, RefreshCw, Send, MessageCircle, KeyRound } from "lucide-react";
import { waLink } from "@/lib/whatsapp";
import { getShopConfig, saveShopConfig, publishShop, pullShopOrders, renewShopLink, shopLink, SHOP_ERRORS, type ShopConfig } from "@/lib/orders/shop";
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
    </div>
  );
}
