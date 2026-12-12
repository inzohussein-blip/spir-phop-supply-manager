"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRouteId } from "@/lib/local/useRouteId";
import {
  IdCard, Package, ListOrdered, FlaskConical, Wrench, Network, Pencil, Printer, Trash2, Lightbulb, AlertTriangle,
  ArrowRight, ArrowLeftRight, X, ShieldCheck, Star, History, CalendarClock, Share2, Images, Cpu, Presentation as PresentIcon, type LucideIcon,
} from "lucide-react";
import {
  getDevice, getDevices, getSettings, backlinks, deleteDevice, getFavs, toggleFav, pushRecent, reviewStatus, exportDevicePackage, stationMaterials,
  type GuideDevice, type GuideSettings, type StationMaterial,
} from "@/lib/guide/store";
import { Img } from "@/components/guide/Img";
import { RichText } from "@/components/guide/RichText";
import { SopSheet, SopPrintStyle, SopFooter, sopCode } from "@/components/guide/SopSheet";
import { Presentation } from "@/components/guide/Presentation";

type Tab = "card" | "materials" | "usage" | "tests" | "maintenance" | "links";
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "card", label: "البطاقة التعريفية", icon: IdCard },
  { id: "materials", label: "المنتجات", icon: Package },
  { id: "usage", label: "طريقة الاستعمال", icon: ListOrdered },
  { id: "tests", label: "المكونات", icon: FlaskConical },
  { id: "maintenance", label: "الحفظ والصور", icon: Wrench },
  { id: "links", label: "أقسام مرتبطة", icon: Network },
];

const money = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });

function Card({ title, icon: Icon, children }: { title: string; icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
      <div className="mb-3 flex items-center gap-2 text-sm font-bold">{Icon && <Icon className="size-4 text-brand" />}{title}</div>
      {children}
    </div>
  );
}
function Row({ k, v }: { k: string; v?: string }) {
  return v ? <div className="grid grid-cols-[120px_1fr] gap-2 border-b border-line py-2 text-sm last:border-0"><span className="text-muted">{k}</span><RichText text={v} /></div> : null;
}

export default function GuideDevicePage() {
  const id = useRouteId();
  const router = useRouter();
  const [device, setDevice] = useState<GuideDevice | null | undefined>(undefined);
  const [all, setAll] = useState<GuideDevice[]>([]);
  const [materials, setMaterials] = useState<StationMaterial[]>([]);
  const [settings, setSettings] = useState<GuideSettings | null>(null);
  const [back, setBack] = useState<{ device: GuideDevice; note?: string }[]>([]);
  const [tab, setTab] = useState<Tab>("card");
  const [zoom, setZoom] = useState<string | null>(null);
  const [withImages, setWithImages] = useState(true);
  const [fav, setFav] = useState(false);
  const [present, setPresent] = useState(false);

  useEffect(() => {
    if (!id) return;
    const d = getDevice(id);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    setDevice(d);
    setAll(getDevices()); setSettings(getSettings());
    setMaterials(d ? stationMaterials(d.name) : []);
    setBack(backlinks(id));
    setTab("card");
    setFav(getFavs().includes(id));
    if (d) pushRecent(id);
  }, [id]);

  if (device === undefined) return null;
  if (!device) return <p className="text-sm text-muted">لم يتم العثور على هذا الجهاز.</p>;

  const rs = reviewStatus(device);
  const troubles = (device.troubles ?? []).filter((r) => r.problem.trim());
  const outLinks = device.links.map((l) => ({ ...l, t: all.find((x) => x.id === l.id) })).filter((l) => l.t);

  async function share() {
    const pkg = await exportDevicePackage(device!.id);
    if (!pkg) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(pkg)], { type: "application/json" }));
    a.download = `guide-device-${((device!.abbr || device!.name_en || device!.name).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "device")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000); // let the download start first
  }

  function remove() {
    if (!window.confirm(`حذف «${device!.name}» من الدليل نهائياً؟ ستُزال روابطه من الأجهزة الأخرى أيضاً.`)) return;
    deleteDevice(device!.id);
    router.push("/guide");
  }

  return (
    <div>
      <div className="no-print">
        <Link href="/guide" className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-ink"><ArrowRight className="size-3.5" /> مكتبة الأقسام</Link>

        {/* Header */}
        <div className="mb-4 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
          {device.coverImageId ? (
            <Img id={device.coverImageId} className="size-20 cursor-zoom-in rounded-xl border border-line bg-white" onClick={() => setZoom(device.coverImageId!)} />
          ) : (
            <span className="grid size-20 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-dark text-white"><Cpu className="size-8" /></span>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold" data-testid="guide-device-name">{device.name}</h1>
            {(device.name_en || device.abbr) && <div className="text-sm text-muted" dir="ltr" style={{ textAlign: "right" }}>{device.name_en}{device.abbr ? ` (${device.abbr})` : ""}</div>}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-medium text-brand-dark">{device.kind || "أخرى"}</span>
              {device.manufacturer && <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs text-muted">{device.manufacturer}</span>}
              <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs text-muted" dir="ltr">{sopCode(device)} · v{device.version ?? 1}</span>
              {rs === "overdue" && <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700"><CalendarClock className="size-3.5" /> المراجعة متأخرة</span>}
              {rs === "soon" && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700"><CalendarClock className="size-3.5" /> المراجعة قريباً</span>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setFav(toggleFav(device.id))}
              title={fav ? "إزالة من المفضّلة" : "إضافة إلى المفضّلة"}
              aria-pressed={fav}
              className={`grid size-9 place-items-center rounded-lg border ${fav ? "border-amber-300 bg-amber-50 text-amber-500" : "border-line text-muted hover:bg-canvas"}`}
            >
              <Star className={`size-4 ${fav ? "fill-current" : ""}`} />
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" checked={withImages} onChange={(e) => setWithImages(e.target.checked)} className="accent-[var(--color-brand)]" /> الصور في الطباعة
            </label>
            <button
              onClick={() => { document.documentElement.requestFullscreen?.().catch(() => {}); setPresent(true); }}
              title="عرض بطاقة القسم كشرائح على الشاشة للعملاء أو الفنيين"
              data-testid="guide-present"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"
            >
              <PresentIcon className="size-4" /> وضع العرض
            </button>
            <button onClick={share} title="تصدير هذا الجهاز مع صوره في ملف لمشاركته" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">
              <Share2 className="size-4" /> مشاركة
            </button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
              <Printer className="size-4" /> طباعة الدليل
            </button>
            <Link href={`/guide/edit?id=${device.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">
              <Pencil className="size-4" /> تعديل
            </Link>
            <button onClick={remove} title="حذف القسم من الدليل" className="grid size-9 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button key={t.id} onClick={() => setTab(t.id)} data-testid={`guide-tab-${t.id}`} className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm ${tab === t.id ? "bg-brand text-white font-semibold" : "text-muted hover:bg-canvas hover:text-ink"}`}>
                <Icon className="size-4" /> {t.label}
              </button>
            );
          })}
        </div>

        {tab === "card" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="استخدام القسم" icon={IdCard}>{device.purpose ? <RichText text={device.purpose} className="text-sm" /> : <p className="text-sm">—</p>}</Card>
            <Card title="نبذة ونصائح الاختيار" icon={Cpu}>{device.summary ? <RichText text={device.summary} className="text-sm" /> : <p className="text-sm">—</p>}</Card>
            <div className="lg:col-span-2">
              <Card title="بيانات القسم" icon={Cpu}>
                <Row k="النوع" v={device.kind} /><Row k="بلد المنشأ / العلامة" v={device.manufacturer} /><Row k="المواصفات" v={device.specs} />
                {!device.kind && !device.manufacturer && !device.specs && <p className="text-sm text-muted">—</p>}
              </Card>
            </div>
            <div className="lg:col-span-2">
              <Card title="ضبط الوثيقة" icon={History}>
                <div className="grid gap-2 text-sm sm:grid-cols-4">
                  <div className="rounded-lg bg-canvas px-3 py-2"><div className="text-[11px] text-muted">الإصدار</div><b dir="ltr">v{device.version ?? 1}</b></div>
                  <div className="rounded-lg bg-canvas px-3 py-2"><div className="text-[11px] text-muted">آخر تعديل</div><b dir="ltr">{new Date(device.updated_at).toLocaleDateString("en-CA")}</b></div>
                  <div className="rounded-lg bg-canvas px-3 py-2"><div className="text-[11px] text-muted">راجعه</div><b>{device.reviewedBy || "—"}</b>{device.reviewedAt && <span className="block text-[11px] text-muted" dir="ltr">{device.reviewedAt}</span>}</div>
                  <div className={`rounded-lg px-3 py-2 ${rs === "overdue" ? "bg-red-50 text-red-700" : rs === "soon" ? "bg-amber-50 text-amber-700" : "bg-canvas"}`}><div className="text-[11px] opacity-70">المراجعة القادمة</div><b dir="ltr">{device.nextReview || "—"}</b></div>
                </div>
                {(device.history?.length ?? 0) > 0 && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer text-xs font-semibold text-brand-dark">سجل الإصدارات ({device.history!.length})</summary>
                    <ul className="mt-2 flex flex-col gap-1">
                      {[...device.history!].reverse().map((h) => (
                        <li key={h.version} className="flex gap-2 text-xs"><b dir="ltr" className="w-8">v{h.version}</b><span className="text-muted" dir="ltr">{new Date(h.at).toLocaleDateString("en-CA")}</span><span>{h.note ?? ""}</span></li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            </div>
            {device.tips.length > 0 && (
              <div className="lg:col-span-2">
                <Card title="ملاحظات من الخبرة العملية" icon={Lightbulb}>
                  <ul className="flex flex-col gap-2">
                    {device.tips.map((t, i) => <li key={i} className="rounded-lg border-r-4 border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-950"><RichText text={t} /></li>)}
                  </ul>
                </Card>
              </div>
            )}
          </div>
        )}

        {tab === "materials" && (
          <div className="grid gap-4">
            <Card title="منتجات القسم في محطة البيع (السعر والمخزون)" icon={Package}>
              <div className="mb-3 flex flex-wrap gap-2" data-testid="guide-device-links">
                <Link href={`/store?device=${encodeURIComponent(device.name)}`} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:bg-canvas">شراء منتجات لهذا الجهاز</Link>
                <Link href={`/station?device=${encodeURIComponent(device.name)}`} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:bg-canvas">بيع منتجات هذا الجهاز</Link>
                <Link href="/store/inventory" className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:bg-canvas">المخزن</Link>
              </div>
              {materials.length === 0 ? (
                <p className="text-sm text-muted">
                  لا منتجات مربوطة بقسم باسم «{device.name}» في محطة البيع على هذا الجهاز. أضفها أو اشترِها من{" "}
                  <Link href="/store/inventory" className="font-semibold text-brand-dark underline">المشتريات والمخزن</Link> بهذا الجهاز فتُضاف تلقائياً.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm" data-testid="guide-station-materials">
                    <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">المنتج</th><th className="py-2 font-medium">السعر</th><th className="py-2 font-medium">الخصم</th><th className="py-2 font-medium">المخزون</th><th className="py-2 font-medium">ملاحظات</th></tr></thead>
                    <tbody>
                      {materials.map((m) => (
                        <tr key={m.id} className="border-b border-line last:border-0">
                          <td className="py-2 pe-3 font-semibold" dir="auto">{m.name}</td>
                          <td className="py-2 pe-3 tabular-nums">{money(m.price)} د.ع</td>
                          <td className="py-2 pe-3 tabular-nums">{m.discount_pct ? `${m.discount_pct}%` : "—"}</td>
                          <td className={`py-2 pe-3 tabular-nums ${m.quantity <= 0 ? "font-semibold text-red-600" : ""}`}>{m.quantity} {m.unit}</td>
                          <td className="py-2 text-xs text-muted">{m.notes ?? ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
            <Card title="منتجات أخرى يستعملها القسم (منتجات، محاليل، مستهلكات)" icon={FlaskConical}>
              {device.materials.length === 0 ? <p className="text-sm text-muted">—</p> : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {device.materials.map((m) => (
                    <div key={m.id} className="rounded-xl border border-line p-2.5 text-sm">
                      <div className="font-semibold" dir="auto">{m.name} {m.role && <span className="rounded-full bg-canvas px-1.5 text-[10px] font-normal text-muted">{m.role}</span>}</div>
                      {m.note && <div className="mt-0.5 text-xs text-muted">{m.note}</div>}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {tab === "usage" && (
          <div className="grid gap-4">
            <Card title="طريقة الاستعمال خطوة بخطوة" icon={ListOrdered}>
              {device.steps.length === 0 ? <p className="text-sm text-muted">لم تُضف خطوات بعد.</p> : (
                <ol className="flex flex-col gap-2.5">
                  {device.steps.map((s, i) => (
                    <li key={s.id} className={`flex gap-3 rounded-xl border p-3 ${s.warn ? "border-red-200 bg-red-50/60" : "border-line"}`}>
                      <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${s.warn ? "bg-red-600" : "bg-brand"}`}>{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        {s.warn && <div className="mb-0.5 inline-flex items-center gap-1 text-xs font-bold text-red-700"><AlertTriangle className="size-3.5" /> تنبيه</div>}
                        <RichText text={s.text} className="text-sm" />
                        {s.imageId && <Img id={s.imageId} className="mt-2 h-40 cursor-zoom-in rounded-lg border border-line bg-white" onClick={() => setZoom(s.imageId!)} />}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
            {troubles.length > 0 && (
              <Card title="حل المشاكل" icon={Wrench}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">المشكلة</th><th className="py-2 font-medium">السبب المحتمل</th><th className="py-2 font-medium">الحل</th></tr></thead>
                    <tbody>
                      {troubles.map((r) => (
                        <tr key={r.id} className="border-b border-line align-top last:border-0">
                          <td className="py-2 pe-3 font-semibold text-red-700"><RichText text={r.problem} /></td>
                          <td className="py-2 pe-3"><RichText text={r.cause} /></td>
                          <td className="py-2 text-brand-dark"><RichText text={r.fix} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
            <Card title="تعليمات السلامة" icon={ShieldCheck}>
              <ul className="list-inside list-disc text-sm">
                {(device.safety?.trim() || settings?.defaultSafety || "").split("\n").filter((x) => x.trim()).map((x, i) => <li key={i}>{x}</li>)}
              </ul>
              {!device.safety?.trim() && <p className="mt-2 text-[11px] text-muted">(التعليمات العامة من الإعدادات)</p>}
            </Card>
          </div>
        )}

        {tab === "tests" && (
          <Card title={`المكونات ونوع البشرة (${device.tests.length})`} icon={FlaskConical}>
            {device.tests.length === 0 ? <p className="text-sm text-muted">لم تُضف مكونات بعد — أضفها من «تعديل».</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm" data-testid="guide-tests">
                  <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">المكوّن</th><th className="py-2 font-medium">الاسم العلمي</th><th className="py-2 font-medium">يناسب</th><th className="py-2 font-medium">ملاحظات</th></tr></thead>
                  <tbody>
                    {device.tests.map((x) => (
                      <tr key={x.id} className="border-b border-line last:border-0">
                        <td className="py-2 pe-3 font-semibold">{x.name}</td>
                        <td className="py-2 pe-3" dir="ltr" style={{ textAlign: "right" }}>{x.code ?? ""}</td>
                        <td className="py-2 pe-3">{x.sample ?? ""}</td>
                        <td className="py-2 text-xs text-muted">{x.note ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        {tab === "maintenance" && (
          <div className="grid gap-4">
            <Card title="الحفظ والصلاحية والتحذيرات" icon={Wrench}>
              {device.maintenance ? <RichText text={device.maintenance} className="whitespace-pre-line text-sm" /> : <p className="text-sm text-muted">—</p>}
            </Card>
            <Card title="معرض الصور" icon={Images}>
              {device.gallery.length === 0 ? <p className="text-sm text-muted">لا صور — أضفها من «تعديل».</p> : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {device.gallery.map((g) => (
                    <figure key={g.id} className="overflow-hidden rounded-xl border border-line">
                      <Img id={g.imageId} className="aspect-square w-full cursor-zoom-in bg-white" onClick={() => setZoom(g.imageId)} />
                      <figcaption className="px-2 py-1.5 text-xs">{g.caption || "—"}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {tab === "links" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="يرتبط بـ" icon={Network}>
              {outLinks.length === 0 ? <p className="text-sm text-muted">لا روابط — أضفها من «تعديل».</p> : (
                <div className="flex flex-col gap-2">
                  {outLinks.map((l) => (
                    <Link key={l.id} href={`/guide/device/${l.id}`} className="rounded-xl border border-line p-3 hover:border-brand">
                      <div className="flex items-center gap-2 text-sm font-semibold text-brand-dark"><ArrowLeftRight className="size-4" /> {l.t!.name} {l.t!.abbr && <span className="text-xs font-normal text-muted" dir="ltr">({l.t!.abbr})</span>}</div>
                      {l.note && <div className="mt-1 text-xs text-muted">{l.note}</div>}
                    </Link>
                  ))}
                </div>
              )}
            </Card>
            <Card title="أقسام تشير إلى هذا الجهاز" icon={Network}>
              {back.length === 0 ? <p className="text-sm text-muted">—</p> : (
                <div className="flex flex-col gap-2">
                  {back.map((b) => (
                    <Link key={b.device.id} href={`/guide/device/${b.device.id}`} className="rounded-xl border border-line p-3 hover:border-brand">
                      <div className="text-sm font-semibold">{b.device.name}</div>
                      {b.note && <div className="mt-1 text-xs text-muted">{b.note}</div>}
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </div>

      {present && <Presentation device={device} all={all} materials={materials} onClose={() => setPresent(false)} />}

      {/* Lightbox */}
      {zoom && (
        <div className="no-print fixed inset-0 z-50 grid place-items-center bg-black/80 p-6" onClick={() => setZoom(null)}>
          <button className="absolute left-4 top-4 grid size-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="إغلاق"><X className="size-5" /></button>
          <Img id={zoom} className="max-h-[85vh] max-w-[90vw] rounded-lg" />
        </div>
      )}

      {settings && (
        <div className="sop-doc hidden bg-white text-black print:block">
          <SopPrintStyle />
          <SopSheet device={device} materials={materials} settings={settings} withImages={withImages} />
          <SopFooter text={settings.footer} />
        </div>
      )}
    </div>
  );
}
