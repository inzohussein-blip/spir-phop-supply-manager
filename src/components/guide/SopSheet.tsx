"use client";

import type { CSSProperties } from "react";
import type { GuideSettings, GuideDevice, StationMaterial } from "@/lib/guide/store";
import { Img } from "./Img";
import { RichText } from "./RichText";

export const SOP_INK = "#164e63"; // cyan-900
export const SOP_ACCENT = "#0891b2";
export const exact = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" } as CSSProperties;

export const sopCode = (t: GuideDevice) => `DEV-${(t.abbr || t.name_en || t.name || "DEVICE").toUpperCase().replace(/\s+/g, "-").slice(0, 24)}`;
const money = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });

/**
 * Print rules for a device guide (one device or the whole manual). Page padding is cloned onto
 * every page, the footer is fixed (repeats per page), blocks never split, and each device in a
 * manual starts on a new page.
 */
export function SopPrintStyle() {
  return (
    <style>{`@media print {
      @page { size: A4; margin: 0; }
      .sop-doc { padding: 12mm 13mm 20mm; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
      .sop-doc .sop-keep, .sop-doc li, .sop-doc tr { break-inside: avoid; }
      .sop-doc .sop-footer { position: fixed; left: 13mm; right: 13mm; bottom: 7mm; }
      .sop-doc .sop-page-break { break-before: page; }
    }`}</style>
  );
}

export function SopFooter({ text }: { text?: string }) {
  if (!text) return null;
  return <div className="sop-footer mt-4 rounded-md px-3 py-1.5 text-center text-[10px] text-white" style={{ background: SOP_INK, ...exact }}>{text}</div>;
}

export function SopLetterhead({ settings, right }: { settings: GuideSettings; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b-2 pb-3" style={{ borderColor: SOP_ACCENT }}>
      <div className="flex items-center gap-3">
        {settings.logoImageId ? <Img id={settings.logoImageId} className="size-16" /> : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/app-logo.png" alt="" className="size-16 object-contain" />
        )}
        <div>
          <div className="text-xl font-extrabold" style={{ color: SOP_INK }}>{settings.title}</div>
          <div className="text-xs text-gray-600">{settings.subtitle}</div>
        </div>
      </div>
      {right && <div className="text-left text-[11px] text-gray-600">{right}</div>}
    </div>
  );
}

/** One device's guide (content only — wrap in `.sop-doc`). */
/** A section heading of the printed manual. */
function H({ children }: { children: string }) {
  return (
    <div className="sop-keep mb-1.5 mt-4 flex items-center gap-2 text-sm font-bold" style={{ color: SOP_INK }}>
      <span className="h-4 w-1.5 rounded" style={{ background: SOP_ACCENT, ...exact }} /> {children}
    </div>
  );
}

export function SopSheet({
  device, materials, settings, withImages, breakBefore = false,
}: { device: GuideDevice; materials: StationMaterial[]; settings: GuideSettings; withImages: boolean; breakBefore?: boolean }) {
  const safety = (device.safety?.trim() || settings.defaultSafety || "").split("\n").map((s) => s.trim()).filter(Boolean);
  const issued = new Date(device.updated_at).toLocaleDateString("en-CA");
  const troubles = (device.troubles ?? []).filter((r) => r.problem.trim());
  const infoRows = [
    ["النوع", device.kind], ["بلد المنشأ / العلامة", device.manufacturer], ["المصادر والعلامات", device.specs],
  ].filter(([, v]) => v?.trim());

  const cell = "border border-gray-300 px-2 py-1";

  return (
    <article className={`text-[12px] leading-relaxed ${breakBefore ? "sop-page-break" : ""}`}>
      <SopLetterhead
        settings={settings}
        right={
          <>
            <div className="font-bold" style={{ color: SOP_ACCENT }}>دليل استعمال قسم</div>
            <div>رمز الوثيقة: <span dir="ltr">{sopCode(device)}</span></div>
            <div>الإصدار: <b dir="ltr">v{device.version ?? 1}</b> · <span dir="ltr">{issued}</span></div>
            {device.nextReview && <div>المراجعة القادمة: <span dir="ltr">{device.nextReview}</span></div>}
          </>
        }
      />

      {/* Title */}
      <div className="sop-keep mt-4 flex items-center gap-3 rounded-lg px-4 py-3 text-white" style={{ background: SOP_INK, ...exact }}>
        <div className="flex-1">
          <div className="text-lg font-extrabold" dir="auto">{device.name}</div>
          {(device.name_en || device.abbr) && <div className="text-xs opacity-90" dir="ltr">{device.name_en}{device.abbr ? ` (${device.abbr})` : ""}</div>}
        </div>
        {withImages && device.coverImageId && <Img id={device.coverImageId} className="h-16 w-24 rounded bg-white" />}
      </div>

      {(device.purpose || device.summary) && (
        <>
          <H>الاستخدام والنبذة</H>
          {device.purpose && <div><b>الاستخدام:</b> <RichText text={device.purpose} /></div>}
          {device.summary && <div><b>نبذة ونصائح الاختيار:</b> <RichText text={device.summary} /></div>}
        </>
      )}

      {infoRows.length > 0 && (
        <>
          <H>بيانات القسم</H>
          <table className="sop-keep w-full border-collapse text-[11.5px]">
            <tbody>
              {infoRows.map(([k, v]) => (
                <tr key={k}><td className={`w-32 bg-gray-50 font-semibold ${cell}`} style={exact}>{k}</td><td className={cell}><RichText text={v} /></td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {(materials.length > 0 || device.materials.length > 0) && (
        <>
          <H>المنتجات التابعة للقسم</H>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="text-white" style={{ background: SOP_ACCENT, ...exact }}>
                <th className={`${cell} text-right`}>المنتج</th>
                <th className={`${cell} text-right`}>الدور / السعر</th>
                <th className={`${cell} text-right`}>ملاحظات</th>
              </tr>
            </thead>
            <tbody>
              {materials.map((m) => (
                <tr key={m.id}>
                  <td className={`${cell} font-semibold`} dir="auto">{m.name}</td>
                  <td className={cell}>{money(m.price)} د.ع{m.discount_pct ? ` (خصم ${m.discount_pct}%)` : ""}</td>
                  <td className={cell}>{m.notes ?? ""}</td>
                </tr>
              ))}
              {device.materials.map((m) => (
                <tr key={m.id}>
                  <td className={`${cell} font-semibold`} dir="auto">{m.name}</td>
                  <td className={cell}>{m.role ?? ""}</td>
                  <td className={cell}>{m.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {device.steps.length > 0 && (
        <>
          <H>طريقة الاستعمال</H>
          <ol className="flex flex-col gap-1.5">
            {device.steps.map((s, i) => (
              <li key={s.id} className={`flex gap-2 rounded-md px-2 py-1.5 ${s.warn ? "border border-red-300 bg-red-50" : ""}`} style={exact}>
                <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: s.warn ? "#dc2626" : SOP_ACCENT, ...exact }}>{i + 1}</span>
                <div className="flex-1">
                  <RichText text={s.text} />
                  {withImages && s.imageId && <Img id={s.imageId} className="mt-1 h-28 rounded border border-gray-200" />}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}

      {device.tests.length > 0 && (
        <>
          <H>المكونات ونوع البشرة</H>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="text-white" style={{ background: SOP_ACCENT, ...exact }}>
                <th className={`${cell} text-right`}>المكوّن</th>
                <th className={`${cell} text-right`}>الاسم العلمي</th>
                <th className={`${cell} text-right`}>يناسب</th>
                <th className={`${cell} text-right`}>ملاحظات</th>
              </tr>
            </thead>
            <tbody>
              {device.tests.map((x) => (
                <tr key={x.id}>
                  <td className={`${cell} font-semibold`}>{x.name}</td>
                  <td className={cell} dir="ltr" style={{ textAlign: "right" }}>{x.code ?? ""}</td>
                  <td className={cell}>{x.sample ?? ""}</td>
                  <td className={cell}>{x.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {device.maintenance && (
        <>
          <H>الحفظ والتحذيرات</H>
          <div className="sop-keep whitespace-pre-line rounded-md border border-gray-300 px-3 py-2"><RichText text={device.maintenance} /></div>
        </>
      )}

      {device.tips.length > 0 && (
        <>
          <H>ملاحظات من الخبرة العملية</H>
          <ul className="flex flex-col gap-1">
            {device.tips.map((t, i) => <li key={i} className="rounded-md border-r-4 bg-amber-50 px-2 py-1" style={{ borderColor: "#f59e0b", ...exact }}><RichText text={t} /></li>)}
          </ul>
        </>
      )}

      {troubles.length > 0 && (
        <>
          <H>حل المشاكل</H>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="text-white" style={{ background: SOP_ACCENT, ...exact }}>
                <th className={`${cell} text-right`}>المشكلة</th>
                <th className={`${cell} text-right`}>السبب المحتمل</th>
                <th className={`${cell} text-right`}>الحل</th>
              </tr>
            </thead>
            <tbody>
              {troubles.map((r) => (
                <tr key={r.id}>
                  <td className={`${cell} font-semibold`}><RichText text={r.problem} /></td>
                  <td className={cell}><RichText text={r.cause} /></td>
                  <td className={cell}><RichText text={r.fix} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {safety.length > 0 && (
        <div className="sop-keep mt-4 rounded-lg border-2 p-3" style={{ borderColor: "#16a34a", background: "#f0fdf4", ...exact }}>
          <div className="mb-1 text-sm font-bold" style={{ color: "#15803d" }}>تعليمات السلامة</div>
          <ul className="list-inside list-disc">{safety.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </div>
      )}

      {/* Sign-off (document control) */}
      <div className="sop-keep mt-6 grid grid-cols-3 gap-4 text-center text-[11px] text-gray-600">
        {[
          ["أعدّه", settings.preparedBy ?? ""],
          ["راجعه واعتمده", [device.reviewedBy, device.reviewedAt].filter(Boolean).join(" — ")],
          ["المراجعة القادمة", device.nextReview ?? ""],
        ].map(([k, v]) => (
          <div key={k}>
            <div className="h-7 font-semibold text-black" dir="auto">{v}</div>
            <div className="border-t border-gray-400 pt-1">{k}</div>
          </div>
        ))}
      </div>
    </article>
  );
}
