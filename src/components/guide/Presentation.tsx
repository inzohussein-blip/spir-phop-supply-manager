"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X, Maximize2, Minimize2, AlertTriangle, Lightbulb } from "lucide-react";
import type { GuideDevice, StationMaterial } from "@/lib/guide/store";
import { Img } from "./Img";
import { RichText } from "./RichText";

/**
 * Presentation mode: a device guide as full-screen slides (for customers or a lab's staff).
 * Keyboard: ← / Space / PageDown = next, → / PageUp = previous, Home / End, Esc = close.
 * Slides are always light (projector friendly) whatever the app theme.
 */

/** `fit`: text-only slide whose font grows (or shrinks) to fill the slide. */
interface Slide { title: string; body: ReactNode; fit?: boolean }

const chunk = <T,>(a: T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const money = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });

export function Presentation({ device, all, materials, onClose }: {
  device: GuideDevice; all: GuideDevice[]; materials: StationMaterial[]; onClose: () => void;
}) {
  const [i, setI] = useState(0);
  const [full, setFull] = useState(false);
  const test = device;

  const slides = useMemo<Slide[]>(() => {
    const s: Slide[] = [];

    // 1. Title
    s.push({
      title: "",
      body: (
        <div className="flex h-full flex-col items-center justify-center gap-[1em] text-center">
          {test.coverImageId ? (
            <Img id={test.coverImageId} className="h-[34%] max-w-[50%] rounded-[0.6em] border border-slate-200 bg-white" />
          ) : (
            <span className="grid size-[5em] place-items-center rounded-[0.8em] bg-brand text-[1.6em] font-extrabold text-white" dir="ltr">{(test.abbr || test.name).slice(0, 6)}</span>
          )}
          <div className="text-[2.6em] font-extrabold leading-tight" dir="auto">{test.name}</div>
          {(test.name_en || test.abbr) && <div className="text-[1.3em] text-slate-500" dir="ltr">{test.name_en}{test.abbr ? ` (${test.abbr})` : ""}</div>}
          <div className="flex flex-wrap justify-center gap-[0.5em]">
            {test.kind && <span className="rounded-full bg-brand-light px-[1em] py-[0.25em] text-[1em] font-semibold text-brand-dark">{test.kind}</span>}
            {test.manufacturer && <span className="rounded-full bg-slate-100 px-[1em] py-[0.25em] text-[1em] text-slate-600">{test.manufacturer}</span>}
          </div>
        </div>
      ),
    });

    // 2. Use & principle & specs
    if (test.purpose?.trim() || test.summary?.trim() || test.specs?.trim()) {
      s.push({
        title: "الاستخدام والنبذة",
        fit: true,
        body: (
          <div className="grid gap-[1em] md:grid-cols-2">
            {test.purpose?.trim() && <Box label="ما هو القسم واستخداماته"><RichText text={test.purpose} /></Box>}
            {test.summary?.trim() && <Box label="نبذة ونصائح الاختيار"><RichText text={test.summary} /></Box>}
            {test.specs?.trim() && <Box label="المواصفات"><div className="whitespace-pre-line"><RichText text={test.specs} /></div></Box>}
          </div>
        ),
      });
    }

    // 3. Materials (the sales station's items + the guide's own list)
    const mats = [
      ...materials.map((m) => ({ id: m.id, name: m.name, role: `${money(m.price)} د.ع`, note: m.notes })),
      ...test.materials.map((m) => ({ id: m.id, name: m.name, role: m.role, note: m.note })),
    ];
    for (const g of chunk(mats, 6)) {
      s.push({
        title: "المنتجات التابعة للقسم",
        fit: true,
        body: (
          <table className="w-full border-collapse">
            <thead><tr className="bg-slate-100 text-right"><th className="p-[0.5em]">المنتج</th><th className="p-[0.5em]">الدور / السعر</th><th className="p-[0.5em]">ملاحظات</th></tr></thead>
            <tbody>
              {g.map((m) => (
                <tr key={m.id} className="border-b border-slate-200 align-top">
                  <td className="p-[0.5em] font-semibold text-brand-dark" dir="auto">{m.name}</td>
                  <td className="p-[0.5em]">{m.role ?? ""}</td>
                  <td className="p-[0.5em] text-slate-600">{m.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ),
      });
    }

    // 4. Steps — a step with an image gets its own slide; text-only steps are grouped by 4.
    const steps = test.steps.filter((x) => x.text.trim() || x.imageId).map((x, n) => ({ ...x, n: n + 1 }));
    let group: typeof steps = [];
    const flush = () => {
      if (!group.length) return;
      const g = group;
      s.push({
        title: "طريقة الاستعمال",
        fit: true,
        body: <div className="flex flex-col gap-[0.7em]">{g.map((x) => <Step key={x.id} n={x.n} warn={x.warn} text={x.text} />)}</div>,
      });
      group = [];
    };
    for (const st of steps) {
      if (st.imageId) {
        flush();
        s.push({
          title: "طريقة الاستعمال",
          body: (
            <div className="grid h-full gap-[1em] md:grid-cols-[1fr_1.2fr]">
              <div className="self-center"><Step n={st.n} warn={st.warn} text={st.text} /></div>
              <Img id={st.imageId} className="h-full max-h-full w-full rounded-[0.6em] border border-slate-200 bg-white" />
            </div>
          ),
        });
      } else {
        group.push(st);
        if (group.length === 4) flush();
      }
    }
    flush();

    // 5. Supported tests
    for (const g of chunk(test.tests.filter((x) => x.name.trim()), 7)) {
      s.push({
        title: "المكونات ونوع البشرة",
        fit: true,
        body: (
          <table className="w-full border-collapse">
            <thead><tr className="bg-slate-100 text-right"><th className="p-[0.5em]">المكوّن</th><th className="p-[0.5em]">الاسم العلمي</th><th className="p-[0.5em]">يناسب</th></tr></thead>
            <tbody>
              {g.map((x) => (
                <tr key={x.id} className="border-b border-slate-200 align-top">
                  <td className="p-[0.5em] font-semibold">{x.name}{x.note && <div className="text-[0.8em] font-normal text-slate-500">{x.note}</div>}</td>
                  <td className="p-[0.5em] text-brand-dark" dir="ltr" style={{ textAlign: "right" }}>{x.code ?? ""}</td>
                  <td className="p-[0.5em]">{x.sample ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ),
      });
    }

    // 6. Maintenance
    if (test.maintenance?.trim()) {
      s.push({ title: "الحفظ والتحذيرات", fit: true, body: <Box label="الحفظ والصلاحية"><div className="whitespace-pre-line"><RichText text={test.maintenance} /></div></Box> });
    }

    // 7. Golden notes
    for (const g of chunk(test.tips.filter((t) => t.trim()), 4)) {
      s.push({
        title: "ملاحظات من ذهب",
        fit: true,
        body: (
          <ul className="flex flex-col gap-[0.7em]">
            {g.map((t, n) => (
              <li key={n} className="flex gap-[0.6em] rounded-[0.5em] border-r-[0.3em] border-amber-400 bg-amber-50 px-[0.8em] py-[0.5em] text-amber-950">
                <Lightbulb className="mt-[0.2em] size-[1.1em] shrink-0 text-amber-500" /><RichText text={t} />
              </li>
            ))}
          </ul>
        ),
      });
    }

    // 8. Troubleshooting
    for (const g of chunk((test.troubles ?? []).filter((r) => r.problem.trim()), 4)) {
      s.push({
        title: "حل المشاكل",
        fit: true,
        body: (
          <table className="w-full border-collapse">
            <thead><tr className="bg-slate-100 text-right"><th className="p-[0.5em]">المشكلة</th><th className="p-[0.5em]">السبب المحتمل</th><th className="p-[0.5em]">الحل</th></tr></thead>
            <tbody>
              {g.map((r) => (
                <tr key={r.id} className="border-b border-slate-200 align-top">
                  <td className="p-[0.5em] font-semibold text-red-700"><RichText text={r.problem} /></td>
                  <td className="p-[0.5em]"><RichText text={r.cause} /></td>
                  <td className="p-[0.5em] text-brand-dark"><RichText text={r.fix} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ),
      });
    }

    // 9. Gallery — one image per slide
    for (const g of test.gallery) {
      s.push({
        title: "معرض الصور",
        body: (
          <div className="flex h-full flex-col items-center justify-center gap-[0.6em]">
            <Img id={g.imageId} className="min-h-0 w-full flex-1 rounded-[0.6em] bg-white" />
            {g.caption && <div className="text-[1.2em] font-semibold">{g.caption}</div>}
          </div>
        ),
      });
    }

    // 10. Related devices
    const links = test.links.map((l) => ({ ...l, t: all.find((x) => x.id === l.id) })).filter((l) => l.t);
    for (const g of chunk(links, 5)) {
      s.push({
        title: "أقسام مرتبطة",
        fit: true,
        body: (
          <div className="flex flex-col gap-[0.6em]">
            {g.map((l) => (
              <div key={l.id} className="rounded-[0.5em] border border-slate-200 px-[0.8em] py-[0.5em]">
                <b className="text-brand-dark">{l.t!.name}</b>{l.t!.abbr && <span className="text-slate-500" dir="ltr"> ({l.t!.abbr})</span>}
                {l.note && <div className="text-[0.85em] text-slate-600">{l.note}</div>}
              </div>
            ))}
          </div>
        ),
      });
    }
    return s;
  }, [test, all, materials]);

  const last = slides.length - 1;
  const go = useCallback((n: number) => setI(Math.max(0, Math.min(last, n))), [last]);

  const exitFull = () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
  const close = useCallback(() => { exitFull(); onClose(); }, [onClose]);
  const toggleFull = () => {
    if (document.fullscreenElement) exitFull();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    onFs();
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowLeft", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) { e.preventDefault(); setI((x) => Math.min(last, x + 1)); }
      else if (["ArrowRight", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
      else if (e.key === "Home") setI(0);
      else if (e.key === "End") setI(last);
      else if (e.key === "Escape") close();
      else if (e.key === "f" || e.key === "F") toggleFull();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberate: re-run only on the listed values
  }, [last, close]);

  const slide = slides[i];

  // Text slides: scale the font so the content fills the slide without overflowing.
  const boxRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = boxRef.current, inner = innerRef.current;
    if (!box || !inner) return;
    if (!slide.fit) { inner.style.fontSize = ""; return; }
    const fit = () => {
      const cs = getComputedStyle(box);
      const room = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      let lo = 0.55, hi = 1.8;
      for (let n = 0; n < 9; n++) {
        const mid = (lo + hi) / 2;
        inner.style.fontSize = `${mid}em`;
        if (inner.scrollHeight <= room) lo = mid; else hi = mid;
      }
      inner.style.fontSize = `${lo}em`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [slide]);
  return (
    <div className="no-print fixed inset-0 z-[60] flex flex-col bg-slate-950 text-white" role="dialog" aria-label="وضع العرض">
      <div className="flex items-center justify-between gap-3 px-4 py-2 text-sm text-white/70">
        <span className="truncate">{test.name}</span>
        <div className="flex items-center gap-1">
          <button onClick={toggleFull} title="ملء الشاشة (F)" className="grid size-9 place-items-center rounded-lg hover:bg-white/10">{full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</button>
          <button onClick={close} title="إغلاق (Esc)" aria-label="إغلاق العرض" className="grid size-9 place-items-center rounded-lg hover:bg-white/10"><X className="size-5" /></button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center px-4">
        <div
          className="slide-light relative flex aspect-video w-full flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl"
          style={{ maxWidth: "min(96vw, calc((100vh - 120px) * 16 / 9))", fontSize: "clamp(12px, min(1.55vw, 2.75vh), 30px)" }}
        >
          {slide.title && (
            <div className="flex items-center gap-[0.6em] border-b-[0.2em] border-brand px-[1.6em] pb-[0.5em] pt-[0.9em]">
              <span className="text-[1.7em] font-extrabold text-brand-dark">{slide.title}</span>
              <span className="ms-auto text-[0.8em] text-slate-400">{test.abbr || test.name}</span>
            </div>
          )}
          <div ref={boxRef} className="min-h-0 flex-1 overflow-hidden px-[1.6em] py-[1em] text-[1.15em] leading-relaxed">
            <div ref={innerRef} className={slide.fit ? "" : "h-full"}>{slide.body}</div>
          </div>
          <div className="h-[0.35em] bg-slate-100"><div className="h-full bg-brand transition-all" style={{ width: `${((i + 1) / slides.length) * 100}%` }} /></div>
        </div>
      </div>

      <div className="flex items-center justify-center gap-3 py-3">
        <button onClick={() => go(i - 1)} disabled={i === 0} aria-label="السابقة" className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30"><ChevronRight className="size-5" /></button>
        <span className="min-w-16 text-center text-sm tabular-nums" dir="ltr">{i + 1} / {slides.length}</span>
        <button onClick={() => go(i + 1)} disabled={i === last} aria-label="التالية" className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30"><ChevronLeft className="size-5" /></button>
      </div>
    </div>
  );
}

function Box({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-[0.7em] border border-slate-200 bg-slate-50 px-[1em] py-[0.7em]">
      <div className="mb-[0.4em] text-[0.85em] font-bold text-brand-dark">{label}</div>
      {children}
    </div>
  );
}

function Step({ n, text, warn }: { n: number; text: string; warn?: boolean }) {
  return (
    <div className={`flex gap-[0.7em] rounded-[0.6em] border px-[0.8em] py-[0.5em] ${warn ? "border-red-200 bg-red-50" : "border-slate-200"}`}>
      <span className={`grid size-[1.8em] shrink-0 place-items-center rounded-full text-[0.9em] font-bold text-white ${warn ? "bg-red-600" : "bg-brand"}`}>{n}</span>
      <div className="min-w-0">
        {warn && <div className="inline-flex items-center gap-[0.3em] text-[0.8em] font-bold text-red-700"><AlertTriangle className="size-[1em]" /> تنبيه</div>}
        <RichText text={text} />
      </div>
    </div>
  );
}
