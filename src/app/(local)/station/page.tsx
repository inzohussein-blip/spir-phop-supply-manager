"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search, Printer, Save, Check, Pencil, Building2, StickyNote, X, RotateCcw, ListChecks, ChevronDown, ReceiptText,
  Gift, Minus, Plus, ExternalLink, AlertTriangle, FileSignature, BadgePercent, Tag, History, Star, PauseCircle, PlayCircle, Trash2, MessageCircle, Download, ChevronLeft, Layers,
} from "lucide-react";
import {
  getLabs, getSales, getSettings, itemRows, createSale, updateSale, ensureLab, saleRef, priceFor, promoFor, promoFree, getPromos, lastLabPrices, itemLots, previewLots, setItemPricing, type Lab, type Sale, type Promo,
} from "@/lib/supply/store";
import { labAccount, previousDebt, saleDues } from "@/lib/supply/finance";
import { getQuote, saveQuote, markQuoteConverted, quoteState, QUOTE_LABEL, type Quote } from "@/lib/supply/quotes";
import { getPrefs, paperCss, PAPERS, type Paper, type StationPrefs } from "@/lib/supply/prefs";
import type { InvoiceLine } from "@/components/docs/InvoiceDoc";
import { downloadFile, makeDocPdf, sendOnWhatsApp } from "@/components/docs/DocActions";
import { useToast } from "@/components/station/Toast";
import { fillTemplate } from "@/lib/settings-shared";
import { todayYmd, writeLS, newId } from "@/lib/local/util";
import { can, lockOn } from "@/lib/supply/staff";
import { money, CURRENCY } from "@/lib/utils";
import type { AppSettings } from "@/lib/settings-shared";
import { inp, box, small, PanelTitle } from "@/components/station/board/ui";
import { BoardPayBox } from "@/components/station/board/BoardPayBox";
import { BoardInvoicePreview } from "@/components/station/board/BoardInvoicePreview";
import { type Line, type Form, type Draft, lineGross, lineDisc, linePct, snap, DRAFTS, getDrafts, hm, plusDays, toInput, fromSale } from "@/components/station/board/lines";
import { invoiceFileName } from "@/lib/pdf";

type ItemRow = ReturnType<typeof itemRows>[number];



function OrderBoard() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const labRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Each line's lot, last price and under-cost note: folded until its small triangle is opened.
  const [openInfo, setOpenInfo] = useState<Set<string>>(new Set());
  // «🎁» (Settings → المجاني): the free box opened on a line that has none yet; «10+2» being typed.
  const [freeOpen, setFreeOpen] = useState<Set<string>>(new Set());
  const [qtyText, setQtyText] = useState<Map<string, string>>(new Map());

  const [items, setItems] = useState<ItemRow[]>([]);
  const [labs, setLabs] = useState<Lab[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [prefs, setPrefs] = useState<StationPrefs | null>(null);

  const [lab, setLab] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [rep, setRep] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Map<string, Line>>(new Map());
  const [q, setQ] = useState("");
  const [openCats, setOpenCats] = useState<Set<string>>(new Set());
  const [paper, setPaper] = useState<Paper>("A4");
  const [editId, setEditId] = useState<string | null>(null);
  const [saved, setSaved] = useState<Sale | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [baseline, setBaseline] = useState("");
  const [labFocus, setLabFocus] = useState(false);
  // Cash or credit (Settings → «البيع الآجل»), a credit invoice's due date and first payment.
  const [pay, setPay] = useState<"cash" | "credit">("cash");
  const [due, setDue] = useState("");
  const [dueTouched, setDueTouched] = useState(false);
  const [paidNow, setPaidNow] = useState("");
  // Invoice or quotation (Settings → «عروض الأسعار»); the quotation being edited / converted.
  const [mode, setMode] = useState<"invoice" | "quote">("invoice");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [fromQuote, setFromQuote] = useState<string | null>(null);
  // The invoices put aside.
  const [drafts, setDrafts] = useState<Draft[]>([]);
  // The clock for the invoice's time (a new invoice shows the time now; kept up to date).
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const tick = () => setClock(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 30_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);

  // Device data is read once mounted (and again when the address bar changes).
  useEffect(() => {
    const p = getPrefs();
    const allLabs = getLabs();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    setItems(itemRows().filter((i) => i.is_active));
    setLabs(allLabs);
    setSettings(getSettings());
    setPrefs(p);
    setPaper(p.defaultPaper);
    setDrafts(getDrafts());
    const d = todayYmd();
    const eid = searchParams.get("edit");
    const s = eid ? getSales().find((x) => x.id === eid) : undefined;
    if (s && s.status === "done") {
      const l = allLabs.find((x) => x.id === s.lab_id);
      const m = fromSale(s);
      const f: Form = { lab: s.lab_name, phone: l?.phone ?? "", city: l?.city ?? "", rep: s.rep ?? "", date: s.sale_date, notes: s.notes ?? "", pay: s.pay ?? "cash", due: s.due_date ?? "", paidNow: "", mode: "invoice" };
      setEditId(s.id); setSaved(s); setMode("invoice"); setQuote(null); setFromQuote(null);
      setLab(f.lab); setPhone(f.phone); setCity(f.city); setRep(f.rep); setDate(f.date); setNotes(f.notes); setLines(m);
      setPay(f.pay); setDue(f.due); setDueTouched(true); setPaidNow("");
      setBaseline(snap(f, m));
      return;
    }
    const qid = searchParams.get("quote");
    const qt = qid ? getQuote(qid) : null;
    if (qt) {
      const m = fromSale(qt);
      const f: Form = { lab: qt.lab_name, phone: qt.lab_phone ?? "", city: "", rep: qt.rep ?? "", date: qt.date, notes: qt.notes ?? "", pay: "cash", due: qt.valid_until, paidNow: "", mode: "quote" };
      setEditId(null); setSaved(null); setQuote(qt); setMode("quote"); setFromQuote(null);
      setLab(f.lab); setPhone(f.phone); setCity(""); setRep(f.rep); setDate(f.date); setNotes(f.notes); setLines(m);
      setPay("cash"); setDue(qt.valid_until); setDueTouched(true); setPaidNow("");
      setBaseline(snap(f, m));
      return;
    }
    setDate(d);
    if (searchParams.get("new") === "quote" && p.quotes) { setMode("quote"); setDueTouched(false); }
    const lid = searchParams.get("lab");
    const l = lid ? allLabs.find((x) => x.id === lid) : undefined;
    if (l) { setLab(l.name); setPhone(l.phone ?? ""); setCity(l.city ?? ""); }
    // From a device's page in «الأجهزة والصيانة» («بيع مواد هذا الجهاز»): its materials shown.
    const dev = searchParams.get("device");
    if (dev) setQ(dev.slice(0, 120));
  }, [searchParams]);

  const labMatches = useMemo(() => {
    const t = lab.trim().toLowerCase();
    if (!labFocus || t.length < 1) return [];
    const exact = labs.some((l) => l.name.trim().toLowerCase() === t);
    if (exact) return [];
    return labs.filter((l) => l.name.toLowerCase().includes(t)).slice(0, 8);
  }, [labs, lab, labFocus]);
  const knownLab = labs.find((l) => l.name.trim().toLowerCase() === lab.trim().toLowerCase());
  const labStats = useMemo(() => {
    if (!knownLab) return null;
    const mine = getSales().filter((s) => s.lab_id === knownLab.id && s.status === "done");
    return { n: mine.length, total: mine.reduce((a, s) => a + s.net_total, 0), last: mine.map((s) => s.sale_date).sort().pop() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownLab?.id, saved]);

  // The lab's last invoice (to repeat it) and the items it orders most.
  const labHistory = useMemo(() => {
    if (!knownLab) return null;
    const mine = getSales().filter((s) => s.lab_id === knownLab.id && s.status === "done").sort((a, b) => b.created_at - a.created_at);
    const qty = new Map<string, number>();
    for (const s of mine) for (const l of s.lines) if (!l.is_free) qty.set(l.item_id, (qty.get(l.item_id) ?? 0) + l.qty);
    return { last: mine[0] ?? null, top: [...qty].sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, 8) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownLab?.id, saved]);

  // What this lab paid for each item last time (Settings → «آخر سعر للمختبر»).
  const lastPrices = useMemo(() => (knownLab && prefs?.lastPrice ? lastLabPrices(knownLab.id) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [knownLab?.id, saved, prefs?.lastPrice]);

  function pickLab(l: Lab) {
    setLab(l.name); setPhone(l.phone ?? ""); setCity(l.city ?? ""); setLabFocus(false);
  }

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const groups = useMemo(() => {
    const term = q.trim().toLowerCase();
    const map = new Map<string, ItemRow[]>();
    for (const it of items) {
      if (term && !it.name.toLowerCase().includes(term) && !(it.device_name ?? "").toLowerCase().includes(term)) continue;
      // An item already on this invoice stays visible even with no stock left.
      if (prefs?.hideOutOfStock && it.quantity <= 0 && !lines.has(it.id)) continue;
      const k = it.device_name?.trim() || "مواد بدون جهاز";
      (map.get(k) ?? map.set(k, []).get(k)!).push(it);
    }
    return Array.from(map.entries());
  }, [items, q, prefs?.hideOutOfStock, lines]);

  // What an edited invoice already took from the stock counts as available again.
  const heldBySaved = useMemo(() => {
    const m = new Map<string, number>();
    if (editId && saved) for (const l of saved.lines) m.set(l.item_id, (m.get(l.item_id) ?? 0) + l.qty);
    return m;
  }, [editId, saved]);
  const available = (id: string) => (byId.get(id)?.quantity ?? 0) + (heldBySaved.get(id) ?? 0);

  /** The price of an item for the lab on the board (its own price when it has one). */
  const priceOf = (it: ItemRow, labId = knownLab?.id) => (prefs?.labPrices ? priceFor(labId, it) : { price: Number(it.price) || 0, pct: Number(it.discount_pct) || 0, special: false });
  const promos = useMemo(() => (prefs?.promos ? getPromos() : []), [prefs?.promos]);
  const promoOf = (id: string): Promo | undefined => { if (!prefs?.promos || !promos.length) return undefined; const it = byId.get(id); return it ? promoFor({ id: it.id, deviceId: it.device_id ?? undefined }, date || undefined) : undefined; };
  /** A line with its free quantity following the promotion (unless typed). */
  const withPromo = (id: string, l: Line): Line => (l.freeAuto === false ? l : { ...l, freeAuto: true, free: promoFree(promoOf(id), l.qty) });

  function toggle(id: string) {
    setLines((cur) => {
      const n = new Map(cur);
      if (n.has(id)) n.delete(id);
      else {
        const it = byId.get(id);
        if (!it) return cur;
        const pr = priceOf(it);
        // A list or lab discount (a percentage) stays one; otherwise the line starts as Settings say (amount).
        n.set(id, withPromo(id, { qty: 1, price: pr.price, pct: pr.pct, free: 0, note: "", src: pr.special ? "lab" : "list", dk: pr.pct > 0 ? "pct" : prefs?.discountKind ?? "amount", amt: 0 }));
      }
      return n;
    });
  }
  const setLine = (id: string, patch: Partial<Line>) =>
    setLines((cur) => {
      const n = new Map(cur);
      const l = n.get(id);
      if (!l) return cur;
      const next: Line = { ...l, ...patch };
      if ("price" in patch || "pct" in patch || "amt" in patch || "nu" in patch) next.src = "manual";
      if ("free" in patch) next.freeAuto = false;
      n.set(id, "qty" in patch ? withPromo(id, next) : next);
      return n;
    });
  // Another lab on the board: the prices not typed by hand follow its own prices.
  useEffect(() => {
    if (!prefs?.labPrices) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    setLines((cur) => {
      let changed = false;
      const n = new Map(cur);
      for (const [id, l] of cur) {
        const it = byId.get(id);
        if (!it || l.src === "manual") continue;
        const pr = priceOf(it);
        if (pr.price !== l.price || pr.pct !== l.pct) { n.set(id, { ...l, price: pr.price, pct: pr.pct, ...(pr.pct > 0 ? { dk: "pct" as const } : {}), src: pr.special ? "lab" : "list" }); changed = true; }
      }
      return changed ? n : cur;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownLab?.id, prefs?.labPrices, byId]);
  // «تاريخ تلقائي» (Settings): a new invoice is dated today — kept in step (a quotation turned into an
  // invoice, an invoice resumed from yesterday, a board left open past midnight), so the preview, the
  // due date and the saved invoice all carry the same date.
  useEffect(() => {
    if (!prefs?.autoDate || editId || mode === "quote") return;
    const t = todayYmd();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- today's date is read in the browser, once mounted and as the clock moves
    if (date !== t) setDate(t);
  }, [prefs?.autoDate, editId, mode, date, clock]);
  // A quotation is valid for the days in Settings; a credit invoice's due date is optional (empty
  // unless chosen — «بعد N يوماً» fills it from Settings).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    if (!dueTouched && date && prefs) setDue(mode === "quote" ? plusDays(date, prefs.quoteValidDays) : "");
  }, [date, dueTouched, prefs, mode]);

  /** The lab's last invoice on the board again, at today's prices (items still sold only). */
  function repeatLast() {
    const last = labHistory?.last;
    if (!last) return;
    if (lines.size && !window.confirm("استبدال البنود الحالية ببنود آخر فاتورة لهذا المختبر؟")) return;
    const m = new Map<string, Line>();
    for (const [id, l] of fromSale(last)) {
      const it = byId.get(id);
      if (!it) continue;
      const pr = priceOf(it);
      // the free quantity stays as it was on that invoice
      m.set(id, { ...l, price: pr.price, pct: pr.pct, dk: pr.pct > 0 ? "pct" : prefs?.discountKind ?? "amount", amt: 0, src: pr.special ? "lab" : "list", freeAuto: false });
    }
    setLines(m);
    toast.show(`أُضيفت بنود الفاتورة ${saleRef(last)} بأسعار اليوم`, "info");
  }
  /** Put the invoice aside on this computer, and start a new one. */
  function holdDraft() {
    if (!lab.trim() && !lines.size) return;
    const d: Draft = { id: newId(), at: Date.now(), form: { lab, phone, city, rep, date, notes, pay, due, paidNow, mode }, lines: [...lines] };
    const list = [d, ...getDrafts()].slice(0, 20);
    writeLS(DRAFTS, list); setDrafts(list);
    setEditId(null); setSaved(null); setQuote(null); setFromQuote(null); setMode("invoice");
    setLab(""); setPhone(""); setCity(""); setRep(""); setNotes(""); setDate(todayYmd()); setPay("cash"); setDueTouched(false); setPaidNow("");
    setLines(new Map()); setQ(""); setBaseline("");
    if (searchParams.get("edit") || searchParams.get("lab") || searchParams.get("quote")) router.replace("/station");
    toast.show("عُلّقت الفاتورة — تجدها في «فواتير معلّقة»", "info");
  }
  function resumeDraft(d: Draft) {
    if (unsaved && !window.confirm("توجد بيانات غير محفوظة — استبدالها بالفاتورة المعلّقة؟")) return;
    const f = d.form;
    setEditId(null); setSaved(null); setQuote(null); setFromQuote(null); setMode(f.mode);
    setLab(f.lab); setPhone(f.phone); setCity(f.city); setRep(f.rep); setDate(f.date); setNotes(f.notes); setPay(f.pay); setDue(f.due); setDueTouched(true); setPaidNow(f.paidNow);
    setLines(new Map(d.lines)); setBaseline("");
    dropDraft(d.id);
  }
  function dropDraft(id: string) {
    const list = getDrafts().filter((x) => x.id !== id);
    writeLS(DRAFTS, list); setDrafts(list);
  }
  /** Enter in the search: the first item shown goes on the invoice (a barcode reader types + Enter). */
  function addFirstMatch() {
    const first = groups.flatMap(([, list]) => list).find((t) => available(t.id) > 0 || lines.has(t.id));
    if (!first) return;
    if (!lines.has(first.id)) toggle(first.id);
    else setLine(first.id, { qty: (lines.get(first.id)?.qty ?? 0) + 1 });
    setQ("");
  }

  const chosen = [...lines.keys()].filter((id) => byId.has(id) || heldBySaved.has(id));
  const totals = useMemo(() => {
    // A free quantity counts at its price in the total and comes off again as a discount.
    let gross = 0, disc = 0, free = 0;
    for (const [, l] of lines) { const f = Math.round(l.free * l.price); gross += lineGross(l) + f; disc += lineDisc(l) + f; free += f; }
    // «تقريب المجموع» (Settings, invoices): the net down to the step, the difference inside the discount.
    const step = mode === "invoice" ? prefs?.roundTo ?? 0 : 0;
    const rounding = step > 0 ? (gross - disc) % step : 0;
    return { gross, disc: disc + rounding, free, net: gross - disc - rounding, rounding };
  }, [lines, prefs?.roundTo, mode]);
  const short = chosen.filter((id) => { const l = lines.get(id)!; return l.qty + l.free > available(id); });
  const empty = chosen.filter((id) => { const l = lines.get(id)!; return l.qty + l.free <= 0; });
  const zeroPrice = chosen.filter((id) => { const l = lines.get(id)!; return l.qty > 0 && l.price <= 0; });
  const ready = chosen.length - new Set([...short, ...empty]).size;
  /** Sold under its cost (after the discount). */
  const belowCost = (id: string) => { const l = lines.get(id); const it = byId.get(id); return !!l && !!it && l.qty > 0 && Number(it.cost) > 0 && (lineGross(l) - lineDisc(l)) / l.qty < Number(it.cost); };
  const underCost = chosen.filter(belowCost);
  /** Over the discount cap (Settings → «الحد الأعلى للخصم»). */
  const overCapOf = (id: string) => { const l = lines.get(id); const cap = prefs?.maxDiscountPct ?? 0; return !!l && cap > 0 && l.qty > 0 && linePct(l) > cap; };
  const overCap = chosen.filter(overCapOf);
  // The cost and profit on the screen (Settings), and — with staff sign-in on — only for an employee
  // who may see the prices.
  const showCost = !!prefs?.boardCost && can("prices");
  /** What the lines cost (the free quantity too), and the invoice's profit. */
  const costOf = (id: string) => { const l = lines.get(id); const it = byId.get(id); return l && it ? (l.qty + l.free) * (Number(it.cost) || 0) : 0; };
  const boardProfit = totals.net - chosen.reduce((a, id) => a + costOf(id), 0);
  /** «اعتماده كسعر بيع للمادة»: the price typed on this invoice becomes the item's sale price (asked first). */
  function adoptPrice(id: string) {
    const l = lines.get(id); const it = byId.get(id);
    if (!l || !it || l.price === Number(it.price)) return;
    if (!window.confirm(`تغيير سعر البيع:\n• ${it.name}: ${money(Number(it.price))} ← ${money(l.price)}\n\nيصبح سعر البيع للمادة في الفواتير القادمة. حفظ؟`)) return;
    setItemPricing(id, { price: l.price });
    setItems(itemRows().filter((i) => i.is_active));
    setLines((cur) => { const n = new Map(cur); const x = n.get(id); if (x) n.set(id, { ...x, src: "list" }); return n; });
    toast.show(`صار سعر بيع «${it.name}» ${money(l.price)}.`, "ok");
  }

  /**
   * The keyboard through a line: Enter goes quantity → free → price → discount → back to the search;
   * on the quantity, + / − (or ↑ / ↓) add or take one.
   */
  function lineKeys(id: string, field: "qty" | "free" | "price" | "disc") {
    return (e: React.KeyboardEvent<HTMLInputElement>) => {
      // «10+2» typed in the quantity (Settings): + is part of it, so only the arrows step.
      const steps = prefs?.freeInput === "plus" ? ["ArrowUp", "ArrowDown"] : ["+", "-", "ArrowUp", "ArrowDown"];
      if (field === "qty" && steps.includes(e.key)) {
        e.preventDefault();
        const l = lines.get(id);
        const pk = Number(byId.get(id)?.pack) > 1 && l?.pk && prefs?.freeInput !== "plus" ? Number(byId.get(id)!.pack) : 1;
        if (l) setLine(id, { qty: Math.max(0, l.qty + (e.key === "+" || e.key === "ArrowUp" ? pk : -pk)) });
        return;
      }
      if (e.key !== "Enter") return;
      e.preventDefault();
      const order = ["qty", "free", "price", "disc"] as const;
      const row = e.currentTarget.closest('[data-testid="board-line"]');
      // The next box this line shows (the free one may be closed or folded).
      const el = order.slice(order.indexOf(field) + 1).map((k) => row?.querySelector<HTMLInputElement>(`[data-kb="${k}"]`)).find(Boolean);
      if (el) { el.focus(); el.select(); } else searchRef.current?.focus();
    };
  }

  const form: Form = { lab, phone, city, rep, date, notes, pay, due, paidNow, mode };
  const isQuote = mode === "quote";
  // The lab's account (credit): its balance now, and after this invoice.
  const account = useMemo(() => (prefs?.credit && knownLab ? labAccount(knownLab.id) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prefs?.credit, knownLab?.id, saved]);
  const unsaved = (!!lab.trim() || lines.size > 0) && snap(form, lines) !== baseline;
  // «ديون سابقة» with the totals (added into «المجموع»): the lab's balance apart from this invoice
  // (a saved credit one is in the balance already).
  const boardPrev = useMemo(() => {
    if (!prefs?.printPrevDebt || isQuote || !knownLab) return 0;
    return Math.max(0, previousDebt(knownLab.id, saved?.pay === "credit" ? saved.id : null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs?.printPrevDebt, isQuote, knownLab?.id, saved]);

  // A credit invoice: what is paid of it and what stays owed (آجل). New: the amount typed in «المبلغ
  // المدفوع» (commas allowed; at most the invoice's net). Saved: its payments as the accounts count them.
  const credit = !!prefs?.credit && pay === "credit" && !isQuote;
  const paidTyped = Math.max(0, Math.round(Number(paidNow.replace(/[,،\s]/g, "")) || 0));
  const savedDue = useMemo(() => (saved?.pay === "credit" ? saleDues().get(saved.id) ?? null : null), [saved]);
  const paidPart = !credit ? 0 : editId && saved?.pay === "credit" && savedDue ? savedDue.paid : Math.min(totals.net, paidTyped);
  const owedPart = !credit ? 0 : editId && saved?.pay === "credit" && savedDue ? savedDue.remaining : Math.max(0, totals.net - paidPart);

  // Leaving the page with unsaved work asks first.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function resetForm() {
    if (unsaved && !window.confirm("توجد بيانات غير محفوظة — هل تريد بدء فاتورة جديدة وتجاهلها؟")) return;
    setEditId(null); setSaved(null); setBaseline(""); setQuote(null); setFromQuote(null); setMode("invoice");
    setLab(""); setPhone(""); setCity(""); setRep(""); setNotes(""); setDate(todayYmd());
    setPay("cash"); setDueTouched(false); setPaidNow("");
    setLines(new Map()); setQ("");
    if (searchParams.get("edit") || searchParams.get("lab") || searchParams.get("quote")) router.replace("/station");
    labRef.current?.focus();
  }

  /** Save (new or edit). Returns the saved invoice, or null after telling why. */
  async function save(): Promise<Sale | null> {
    if (!lab.trim()) { toast.show("أدخل اسم المختبر أولاً", "warn"); labRef.current?.focus(); return null; }
    if (!chosen.length || !toInput(lines).length) { toast.show("اختر مادة واحدة على الأقل", "warn"); return null; }
    if (short.length) { toast.show(`الكمية غير كافية في المخزن: ${short.map((id) => byId.get(id)?.name).join("، ")}`, "warn"); return null; }
    if (pay === "credit" && account?.lab.credit_limit && account.balance + totals.net - Math.min(totals.net, paidTyped) > account.lab.credit_limit
      && !window.confirm(`سيتجاوز رصيد «${account.lab.name}» حدّه الأعلى (${money(account.lab.credit_limit)}). متابعة؟`)) return null;
    // «تنبيه قبل بيع دفعة منتهية» (Settings): the batches this sale would take, checked before saving.
    if (prefs?.lots && prefs.warnExpiredSale) {
      const today = todayYmd();
      const expired = previewLots(toInput(lines), editId ? saved?.lines ?? [] : []).filter((x) => x.expiry && x.expiry < today);
      if (expired.length && !window.confirm(`تنبيه: ستُباع كمية من دفعات منتهية الصلاحية:\n${expired.map((x) => `• ${x.item_name} — لوت ${x.lot} (انتهت ${x.expiry}) × ${x.qty}`).join("\n")}\n\nمتابعة الحفظ؟`)) return null;
    }
    // «الحد الأعلى للخصم» (Settings): asked, or refused unless the signed-in employee may change prices.
    if (overCap.length) {
      const names = overCap.map((id) => `• ${byId.get(id)?.name} (${linePct(lines.get(id)!)}%)`).join("\n");
      if (prefs?.discountCapPolicy === "block" && !(lockOn() && can("prices"))) { toast.show(`لا يُحفظ: خصم أعلى من الحد (${prefs.maxDiscountPct}%) — ${overCap.map((id) => byId.get(id)?.name).join("، ")}`, "warn"); return null; }
      if (!window.confirm(`خصم أعلى من الحد المسموح (${prefs?.maxDiscountPct}%):\n${names}\n\nمتابعة الحفظ؟`)) return null;
    }
    // «سعر بيع أقل من الشراء» (Settings): refused, or asked.
    if (underCost.length && prefs?.belowCostPolicy === "block") { toast.show(`لا يُحفظ: ${underCost.map((id) => byId.get(id)?.name).join("، ")} تُباع بأقل من كلفتها (الإعدادات: منع الحفظ).`, "warn"); return null; }
    if (underCost.length && !window.confirm(`${underCost.length} مادة تُباع بأقل من كلفتها:\n${underCost.map((id) => `• ${byId.get(id)?.name}`).join("\n")}\n\nمتابعة الحفظ؟`)) return null;
    const labId = ensureLab(lab, { phone, city });
    if (!labId) return null;
    const credit = prefs?.credit && pay === "credit";
    // «تاريخ تلقائي» (Settings): a new invoice is dated the day it is saved.
    const saleDate = prefs?.autoDate && !editId ? todayYmd() : date;
    const input = { labId, date: saleDate, notes, rep, lines: toInput(lines), pay: credit ? ("credit" as const) : ("cash" as const), due_date: credit ? due : undefined, paid_now: credit ? Math.min(totals.net, paidTyped) : 0, quote_id: fromQuote ?? undefined, ...(prefs?.roundTo ? { roundTo: prefs.roundTo } : {}) };
    const r = editId ? await updateSale(editId, input) : await createSale(input);
    if (!r.ok || !r.id) { toast.show(r.error ?? "تعذّر الحفظ على هذا الجهاز", "warn"); return null; }
    if (fromQuote) { markQuoteConverted(fromQuote, r.id); setFromQuote(null); setQuote(null); }
    const s = getSales().find((x) => x.id === r.id) ?? null;
    setEditId(r.id); setSaved(s); setPaidNow("");
    setItems(itemRows().filter((i) => i.is_active)); setLabs(getLabs());
    setBaseline(snap({ ...form, paidNow: "" }, lines));
    if (!editId) router.replace(`/station?edit=${r.id}`);
    return s;
  }
  /** Save the quotation (no stock is taken). */
  async function saveAsQuote(): Promise<Quote | null> {
    if (!lab.trim()) { toast.show("أدخل اسم المختبر أولاً", "warn"); labRef.current?.focus(); return null; }
    if (!toInput(lines).length) { toast.show("اختر مادة واحدة على الأقل", "warn"); return null; }
    const r = await saveQuote({ id: quote?.id, labId: knownLab?.id ?? null, labName: lab, labPhone: phone, date, notes, rep, lines: toInput(lines), validDays: prefs?.quoteValidDays ?? 15, validUntil: due });
    if (!r.ok || !r.id) { toast.show(r.error ?? "تعذّر الحفظ", "warn"); return null; }
    const qt = getQuote(r.id);
    setQuote(qt);
    setBaseline(snap(form, lines));
    if (!quote) router.replace(`/station?quote=${r.id}`);
    return qt;
  }
  /** Turn the quotation on the board into an invoice (saved as an invoice next). */
  function convertQuote() {
    if (!quote) return;
    setFromQuote(quote.id); setMode("invoice"); setDueTouched(false);
    toast.show("راجع البنود ثم احفظ — تُحفظ فاتورة ويُغلق العرض", "info");
  }

  async function onSave() {
    if (isQuote) {
      const qt = await saveAsQuote();
      if (qt) { toast.show(`تم حفظ عرض السعر ${qt.quote_ref}`); setJustSaved(true); setTimeout(() => setJustSaved(false), 1600); }
      return;
    }
    const wasEdit = !!editId;
    const s = await save();
    if (!s) return;
    toast.show(wasEdit ? `تم تحديث الفاتورة ${saleRef(s)}` : `تم حفظ الفاتورة ${saleRef(s)}`);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1600);
  }

  async function onPrint() {
    if (prefs?.warnZeroPrice && zeroPrice.length) {
      const names = zeroPrice.map((id) => `• ${byId.get(id)?.name}`).join("\n");
      if (!window.confirm(`${zeroPrice.length} مادة بسعر صفر (وليست مجانية):\n${names}\n\nهل تريد المتابعة؟`)) return;
    }
    if (isQuote) {
      const qt = unsaved || !quote ? await saveAsQuote() : quote;
      if (!qt) return;
      setTimeout(() => window.print(), 120);
      return;
    }
    const s = unsaved || !saved ? await save() : saved;
    if (!s) return;
    toast.show("تم الحفظ — جارٍ فتح نافذة الطباعة");
    setTimeout(() => window.print(), 120);
  }

  /** Save, then the invoice as a PDF file (once the sheet shows its saved number). */
  const [pdfBusy, setPdfBusy] = useState<"" | "pdf" | "wa">("");
  async function savedPdf(): Promise<{ file: File; sale: Sale } | null> {
    const s = unsaved || !saved ? await save() : saved;
    if (!s || !settings) return null;
    await new Promise((r) => setTimeout(r, 200));
    const file = await makeDocPdf("doc-sheet", invoiceFileName(s.lab_name, saleRef(s)), paper);
    return file ? { file, sale: s } : null;
  }
  /** Save, make the invoice's PDF and send it to the lab on WhatsApp (the share sheet with the file, or
   *  the file downloaded and the lab's chat opened with the message). */
  async function onWhatsApp() {
    setPdfBusy("wa");
    const r = await savedPdf().finally(() => setPdfBusy(""));
    if (!r || !settings) return;
    const msg = fillTemplate(settings.shareMessage, { document: `فاتورة رقم ${saleRef(r.sale)}`, company: settings.companyName, lab: r.sale.lab_name });
    const tel = phone.trim() || getLabs().find((l) => l.id === r.sale.lab_id)?.phone || "";
    await sendOnWhatsApp(r.file, { phone: tel, message: msg, countryCode: settings.countryCode });
  }
  /** Save, then download the invoice's PDF (the small «PDF» button, switched on in the settings). */
  async function onPdf() {
    setPdfBusy("pdf");
    const r = await savedPdf().finally(() => setPdfBusy(""));
    if (r) downloadFile(r.file);
  }

  // Keyboard shortcuts: Ctrl+S save, Ctrl+P print (e.code keeps them working on an Arabic layout).
  const actions = useRef({ onSave, onPrint });
  useEffect(() => { actions.current = { onSave, onPrint }; });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.code === "KeyS") { e.preventDefault(); void actions.current.onSave(); }
      else if (e.code === "KeyP") { e.preventDefault(); void actions.current.onPrint(); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!settings || !prefs) return null;

  // The invoice preview, from what is on the board now.
  const previewLines: InvoiceLine[] = [];
  for (const id of chosen) {
    const l = lines.get(id)!;
    const it = byId.get(id);
    const name = it?.name ?? saved?.lines.find((x) => x.item_id === id)?.item_name ?? "";
    const device = it?.device_name ?? null;
    // Saved and unchanged: the batches it was taken from are known (printed when on).
    const lotsOf = (free: boolean) => (!unsaved && saved ? saved.lines.find((x) => x.item_id === id && x.is_free === free)?.lots ?? null : null);
    if (l.qty > 0) previewLines.push({ item_name: name, device_name: device, qty: l.qty, unit_price: l.price, discount_pct: linePct(l), ...((l.dk === "amount" || l.dk === "net") && lineDisc(l) > 0 ? { discount_amount: lineDisc(l) } : {}), is_free: false, line_total: lineGross(l) - lineDisc(l), note: l.note || null, lots: lotsOf(false) });
    if (l.free > 0) previewLines.push({ item_name: name, device_name: device, qty: l.free, unit_price: l.price, discount_pct: 0, is_free: true, line_total: 0, note: l.note || null, lots: lotsOf(true) });
  }

  return (
    <div>
      {toast.node}
      <style>{paperCss(paper)}</style>

      {/* ── Order board (screen only) ─────────────────────────────────────────── */}
      <div className="no-print">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              {(editId || quote) && <Pencil className="size-5 text-brand-dark" />}
              {isQuote
                ? (quote ? `عرض السعر ${quote.quote_ref}` : "عرض سعر جديد")
                : editId ? `تعديل الفاتورة ${saved ? saleRef(saved) : ""}` : fromQuote ? "فاتورة من عرض سعر" : "البيع المباشر وطباعة الفاتورة"}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
              {isQuote
                ? "عرض سعر للمختبر — لا يُخصم من المخزن، ويتحوّل إلى فاتورة متى وافق المختبر."
                : editId
                ? "عدّل البيانات ثم احفظ — تُحدَّث الفاتورة نفسها ويُصحَّح المخزن."
                : "أدخل المختبر ثم اختر المواد وحدّد الكميات والأسعار والمجاني — يعمل بدون إنترنت."}
              {quote && (
                <span data-testid="quote-state" className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{QUOTE_LABEL[quoteState(quote)]} · حتى {quote.valid_until}</span>
              )}
              {unsaved && (
                <span data-testid="board-unsaved" className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                  <span className="size-1.5 rounded-full bg-amber-500" /> غير محفوظ
                </span>
              )}
              {saved && !unsaved && (
                <Link href={`/station/invoice/${saved.id}`} className="inline-flex items-center gap-1 rounded-full bg-brand-light px-2 py-0.5 text-xs font-medium text-brand-dark hover:underline">
                  <ExternalLink className="size-3" /> PDF وواتساب
                </Link>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {prefs.quotes && !editId && !fromQuote && (
              <div className="flex overflow-hidden rounded-lg border border-line text-sm" data-testid="board-mode">
                {([["invoice", "فاتورة"], ["quote", "عرض سعر"]] as const).map(([k, l]) => (
                  <button key={k} onClick={() => { if (quote && k === "invoice") return; setMode(k); setDueTouched(false); }} disabled={!!quote && k === "invoice"} className={`px-3 py-1.5 disabled:opacity-40 ${mode === k ? "bg-brand text-white" : "hover:bg-canvas"}`}>{l}</button>
                ))}
              </div>
            )}
            {quote && quoteState(quote) === "open" && (
              <button onClick={convertQuote} data-testid="quote-convert" className="inline-flex items-center gap-1.5 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-light">
                <FileSignature className="size-4" /> تحويل إلى فاتورة
              </button>
            )}
            {!editId && !quote && (
              <button onClick={holdDraft} disabled={!lab.trim() && !lines.size} title="حفظها جانباً على هذا الحاسوب لخدمة مختبر آخر" data-testid="board-hold" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas disabled:opacity-40">
                <PauseCircle className="size-4" /> تعليق
              </button>
            )}
            <button onClick={resetForm} title="بدء فاتورة جديدة وتفريغ الحقول" data-testid="board-new" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">
              <RotateCcw className="size-4" /> فاتورة جديدة
            </button>
            <div className="flex overflow-hidden rounded-lg border border-line text-sm">
              {PAPERS.map(([p, t]) => (
                <button key={p} onClick={() => setPaper(p)} data-testid={`paper-${p}`} className={`px-3 py-1.5 ${paper === p ? "bg-brand text-white" : "hover:bg-canvas"}`}>{t}</button>
              ))}
            </div>
            <button
              onClick={onSave}
              title="حفظ (Ctrl+S)"
              data-testid="board-save"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm ${justSaved ? "border-teal-300 bg-teal-50 text-brand-dark" : "border-line hover:bg-canvas"}`}
            >
              {justSaved ? <Check className="size-4" strokeWidth={3} /> : <Save className="size-4" />}
              {justSaved ? "تم الحفظ" : isQuote ? "حفظ العرض" : "حفظ"}
            </button>
            <button onClick={onPrint} title="طباعة (Ctrl+P)" data-testid="board-print" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
              <Printer className="size-4" /> طباعة {paper === "80mm" ? "إيصال" : paper}
            </button>
          </div>
        </div>

        {drafts.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/50 px-3 py-2 text-sm" data-testid="board-drafts">
            <span className="flex items-center gap-1 text-xs font-semibold text-amber-800"><PauseCircle className="size-4" /> فواتير معلّقة</span>
            {drafts.map((d) => (
              <span key={d.id} className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-surface ps-1 pe-2 py-0.5">
                <button type="button" onClick={() => resumeDraft(d)} data-testid="draft-resume" className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-amber-50" title="متابعة">
                  <PlayCircle className="size-4 text-brand" /> {d.form.lab || "بلا مختبر"} <span className="text-[11px] text-muted tabular-nums">· {d.lines.length} مادة · {new Date(d.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
                </button>
                <button type="button" onClick={() => { if (window.confirm("حذف الفاتورة المعلّقة؟")) dropDraft(d.id); }} aria-label="حذف المعلّقة" className="grid size-5 place-items-center rounded text-muted hover:text-red-600"><Trash2 className="size-3.5" /></button>
              </span>
            ))}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
          {/* Lab + items */}
          <div className="flex min-w-0 flex-col gap-4">
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <PanelTitle icon={Building2} title="بيانات المختبر" />
                  {prefs.autoDate && (
                    <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs tabular-nums text-muted" data-testid="board-when" title="تاريخ الفاتورة تلقائي — يُغيَّر من الإعدادات">
                      {editId && saved ? saved.sale_date : todayYmd()}{prefs.printTime && (saved?.created_at ?? clock) ? ` · ${hm(saved?.created_at ?? clock)}` : ""}
                    </span>
                  )}
                </div>
                {knownLab
                  ? <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-brand-dark">مختبر مسجّل</span>
                  : lab.trim() && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">يُضاف إلى سجل المختبرات عند الحفظ</span>}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  اسم المختبر *
                  <div className="relative">
                    <input
                      ref={labRef}
                      data-testid="board-lab"
                      value={lab}
                      onChange={(e) => setLab(e.target.value)}
                      onFocus={() => setLabFocus(true)}
                      onBlur={() => setTimeout(() => setLabFocus(false), 150)}
                      autoComplete="off"
                      className={`mt-1 ${inp}`}
                    />
                    {labMatches.length > 0 && (
                      <div className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-line bg-surface shadow-[var(--shadow-pop)]">
                        {labMatches.map((l) => (
                          <button key={l.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickLab(l)} className="flex w-full items-center gap-2 px-3 py-2 text-right text-sm hover:bg-canvas">
                            <Building2 className="size-4 text-muted" />
                            <span className="flex-1 truncate font-medium">{l.name}</span>
                            {!l.is_active && <span className="rounded-full bg-canvas px-1.5 text-[10px] text-muted">غير نشط</span>}
                            {l.phone && <span className="text-xs text-muted" dir="ltr">{l.phone}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </label>
                <label className="text-sm font-medium">
                  رقم الهاتف
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" className={`mt-1 ${inp} text-right`} />
                </label>
                <label className="text-sm font-medium">
                  العنوان
                  <input value={city} onChange={(e) => setCity(e.target.value)} className={`mt-1 ${inp}`} />
                </label>
                {!prefs.autoDate && (
                  <label className="text-sm font-medium">
                    تاريخ الفاتورة
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="board-date" className={`mt-1 ${inp}`} />
                  </label>
                )}
                {prefs.reps.length > 0 ? (
                  <label className="text-sm font-medium">
                    المندوب
                    <select value={rep} onChange={(e) => setRep(e.target.value)} data-testid="board-rep" className={`mt-1 ${inp}`}>
                      <option value="">—</option>
                      {rep && !prefs.reps.includes(rep) && <option value={rep}>{rep}</option>}
                      {prefs.reps.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </label>
                ) : (
                  <div className="flex items-end text-xs text-muted">أضف المندوبين من الإعدادات ليظهر حقل «المندوب».</div>
                )}
              </div>
              {isQuote && (
                <label className="mt-4 block text-xs text-muted">العرض صالح حتى
                  <input type="date" value={due} onChange={(e) => { setDue(e.target.value); setDueTouched(true); }} data-testid="quote-valid" className={`mt-1 block w-48 ${inp}`} />
                </label>
              )}
              {labStats && labStats.n > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-canvas px-2.5 py-1">فواتير سابقة: <b className="tabular-nums">{labStats.n}</b></span>
                  <span className="rounded-full bg-canvas px-2.5 py-1">مجموع المشتريات: <b className="tabular-nums">{money(labStats.total)}</b></span>
                  {labStats.last && <span className="rounded-full bg-canvas px-2.5 py-1">آخر شراء: <b className="tabular-nums">{labStats.last}</b></span>}
                  <Link href={`/station/labs?open=${knownLab!.id}`} className="rounded-full border border-line px-2.5 py-1 text-brand-dark hover:bg-canvas">السجل الكامل</Link>
                </div>
              )}
              {labHistory?.last && !editId && (
                <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="board-lab-history">
                  <button type="button" onClick={repeatLast} data-testid="board-repeat" className="inline-flex items-center gap-1.5 rounded-lg border border-brand px-3 py-1.5 text-xs font-semibold text-brand-dark hover:bg-brand-light">
                    <History className="size-3.5" /> كرّر آخر فاتورة ({saleRef(labHistory.last)})
                  </button>
                  {labHistory.top.filter((id) => byId.has(id)).map((id) => {
                    const on = lines.has(id);
                    return (
                      <button key={id} type="button" onClick={() => (on ? setLine(id, { qty: (lines.get(id)?.qty ?? 0) + 1 }) : toggle(id))} disabled={!on && available(id) <= 0} data-testid="board-fav" data-name={byId.get(id)!.name}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs disabled:opacity-40 ${on ? "border-brand bg-brand-light/60 text-brand-dark" : "border-line hover:bg-canvas"}`}>
                        <Star className="size-3" /> {byId.get(id)!.name}{on ? ` · ${lines.get(id)!.qty}` : ""}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-4 border-t border-line pt-4">
                <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><StickyNote className="size-4" /> ملاحظات الفاتورة</div>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="تُطبع أسفل الفاتورة (موعد التسليم، طريقة الدفع…)" className={inp} />
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
              <div className="mb-3 flex items-center justify-between">
                <PanelTitle icon={ListChecks} title="اختيار المواد" hint="اضغط على المادة لإضافتها" />
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${lines.size ? "bg-brand-light font-semibold text-brand-dark" : "text-muted"}`}>{lines.size} محدَّد</span>
                  {lines.size > 0 && (
                    <button type="button" onClick={() => setLines(new Map())} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted hover:bg-red-50 hover:text-red-600">
                      <X className="size-3.5" /> مسح
                    </button>
                  )}
                </div>
              </div>
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => {
                  if (e.key === "Enter" && q.trim()) { e.preventDefault(); addFirstMatch(); }
                  // ↓ from the search: to the last line's quantity (the keyboard way through the lines).
                  else if (e.key === "ArrowDown" && !q.trim()) { const all = document.querySelectorAll<HTMLInputElement>('[data-testid="board-line"] [data-kb="qty"]'); const last = all[all.length - 1]; if (last) { e.preventDefault(); last.focus(); last.select(); } }
                }} data-testid="board-search" placeholder="ابحث عن مادة أو جهاز… (Enter يضيف أول نتيجة، ويصلح لقارئ الباركود)" className={`${inp} pr-9`} />
              </div>
              {items.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">لا توجد مواد. أضفها من <Link href={prefs.stationItems ? "/station/items" : "/store/inventory"} className="font-semibold text-brand-dark underline">{prefs.stationItems ? "المواد والأسعار" : "المشتريات والمخزن"}</Link>.</p>
              ) : groups.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">لا مواد مطابقة.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {groups.map(([cat, list]) => {
                    const foldable = prefs.collapseGroups;
                    const isOpen = !foldable || !!q.trim() || openCats.has(cat);
                    const picked = list.filter((t) => lines.has(t.id)).length;
                    return (
                      <div key={cat}>
                        {foldable ? (
                          <button
                            type="button"
                            onClick={() => setOpenCats((s) => { const n = new Set(s); if (n.has(cat)) n.delete(cat); else n.add(cat); return n; })}
                            aria-expanded={isOpen}
                            className="mb-1.5 flex w-full items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-right text-sm font-semibold hover:border-brand"
                          >
                            <ChevronDown className={`size-4 shrink-0 text-muted transition-transform ${isOpen ? "" : "rotate-90"}`} />
                            <span className="flex-1">{cat}</span>
                            {picked > 0 && <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">{picked}</span>}
                            <span className="text-xs font-normal text-muted tabular-nums">{list.length}</span>
                          </button>
                        ) : (
                          <div className="mb-1.5 text-xs font-semibold text-muted">{cat}</div>
                        )}
                        {isOpen && (
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {list.map((t) => {
                              const on = lines.has(t.id);
                              const out = available(t.id) <= 0;
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  data-testid="board-item"
                                  data-name={t.name}
                                  disabled={out && !on}
                                  onClick={() => (on && prefs?.mergeRepeat ? setLine(t.id, { qty: (lines.get(t.id)?.qty ?? 0) + 1 }) : toggle(t.id))}
                                  title={out && !on ? "نفد من المخزن" : undefined}
                                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-right text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${on ? "border-brand bg-brand-light/60" : "border-line hover:bg-canvas"}`}
                                >
                                  <span className={`grid size-4 shrink-0 place-items-center rounded border ${on ? "border-brand bg-brand text-white" : "border-line"}`}>
                                    {on && <Check className="size-3" strokeWidth={3} />}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate">{t.name}</span>
                                    <span className="block text-[11px] text-muted tabular-nums">
                                      {(() => { const pr = priceOf(t); return <>{money(pr.price)}{pr.pct ? ` · خصم ${pr.pct}%` : ""}{pr.special ? " · سعر خاص" : ""}</>; })()}
                                    </span>
                                  </span>
                                  {prefs.showStock && (
                                    <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${out ? "bg-red-50 text-red-600" : t.quantity <= (t.min_qty ?? 3) ? "bg-amber-50 text-amber-700" : "bg-canvas text-muted"}`}>
                                      {out ? "نفد" : `${t.quantity} ${t.unit}`}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Invoice lines */}
          <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
            <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <PanelTitle icon={ReceiptText} title="بنود الفاتورة" hint="الكمية والسعر والخصم والمجاني لكل مادة" />
                {chosen.length > 0 && <span className="text-xs tabular-nums text-muted">{ready}/{chosen.length}</span>}
              </div>
              {chosen.length > 0 && (
                <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                  <div className={`h-full rounded-full transition-[width] duration-300 ${ready === chosen.length ? "bg-brand" : "bg-amber-400"}`} style={{ width: `${(ready / chosen.length) * 100}%` }} />
                </div>
              )}
              {chosen.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">اختر مواد لإضافتها إلى الفاتورة.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {chosen.map((id) => {
                    const l = lines.get(id)!;
                    const it = byId.get(id);
                    const name = it?.name ?? saved?.lines.find((x) => x.item_id === id)?.item_name ?? "";
                    const over = l.qty + l.free > available(id);
                    // What folds under the line's triangle: its lot, the lab's last price, the under-cost note.
                    const lp = lastPrices?.get(id) && !editId ? lastPrices.get(id)! : null;
                    const lpDiff = !!lp && !(lp.price === l.price && lp.pct === linePct(l));
                    const hasLots = !!prefs?.lots && itemLots(id).length > 0;
                    const under = belowCost(id);
                    // A price typed on this invoice, against the list (or the lab's own) price.
                    const base = it && l.src === "manual" ? priceOf(it).price : null;
                    const typed = base != null && base !== l.price;
                    const fi = prefs?.freeInput ?? "button";
                    const pack = Number(it?.pack) > 1 ? Number(it!.pack) : 0;
                    const byCarton = pack > 1 && !!l.pk && fi !== "plus";
                    const step = byCarton ? pack : 1;
                    // The note (and, when chosen, the free quantity) live under the triangle too.
                    const hasInfo = true;
                    const freeInput = (
                      <input data-testid="line-free" data-kb="free" onKeyDown={lineKeys(id, "free")} value={l.free} onChange={(e) => setLine(id, { free: Math.max(0, Math.round(Number(e.target.value) || 0)) })} inputMode="numeric" aria-label="الكمية المجانية" className={`${box} w-14 text-center`} />
                    );
                    const info = openInfo.has(id);
                    return (
                      <div key={id} data-testid="board-line" data-name={name} className={`group rounded-xl border p-2.5 ${over ? "border-red-300 bg-red-50/40" : "border-line"}`}>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
                          {l.src === "lab" && <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700" data-testid="line-special"><Tag className="size-3" /> سعر خاص</span>}
                          {promoOf(id) && <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700" data-testid="line-promo"><BadgePercent className="size-3" /> {promoOf(id)!.buy}+{promoOf(id)!.free}</span>}
                          {hasInfo && (
                            <button type="button" onClick={() => setOpenInfo((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
                              aria-expanded={info} aria-label={`تفاصيل ${name}`} title={["ملاحظة", fi === "fold" && "المجاني", hasLots && "اللوت", lp && "آخر سعر لهذا المختبر", typed && "السعر في هذه الفاتورة", under && "السعر بعد الخصم أقل من الكلفة"].filter(Boolean).join(" · ")}
                              data-testid="line-more" data-under={under || undefined} data-last={lpDiff || undefined}
                              className={`inline-flex shrink-0 items-center gap-0.5 rounded-md border px-1 py-0.5 text-[10px] ${under ? "border-amber-300 bg-amber-50 text-amber-700" : "border-line text-muted hover:bg-canvas"}`}>
                              {info ? <ChevronDown className="size-3" /> : <ChevronLeft className="size-3" />}
                              {under && <AlertTriangle className="size-3" />}
                              {lpDiff && <History className="size-3 text-violet-600" />}
                              {typed && <Tag className="size-3 text-amber-700" />}
                              {hasLots && <Layers className="size-3" />}
                              {fi === "fold" && l.free > 0 && <span className="inline-flex items-center text-emerald-700"><Gift className="size-3" />{l.free}</span>}
                              {l.note.trim() && <StickyNote className="size-3" />}
                            </button>
                          )}
                          <button type="button" onClick={() => toggle(id)} title="إزالة المادة" className="grid size-6 place-items-center rounded-md text-muted hover:bg-red-50 hover:text-red-600">
                            <X className="size-3.5" />
                          </button>
                        </div>
                        <div className={`grid gap-1.5 ${fi === "column" ? "grid-cols-[1.5fr_0.45fr_1.25fr_0.9fr]" : "grid-cols-[1.6fr_1.1fr_0.9fr]"}`}>
                          <div className="text-[11px] text-muted">
                            <div className="flex items-center justify-between gap-1">
                              <span>{fi === "plus" ? "الكمية + المجاني" : "الكمية"}</span>
                              {/* An item sold by the carton too: typed in cartons or pieces (kept in pieces). */}
                              {pack > 1 && fi !== "plus" && (
                                <span className="inline-flex overflow-hidden rounded border border-line" role="group" aria-label="الوحدة">
                                  {([[false, "قطعة"], [true, "كارتون"]] as const).map(([v, t]) => (
                                    <button key={t} type="button" data-testid={v ? "line-pk-carton" : "line-pk-piece"} aria-pressed={!!l.pk === v}
                                      onClick={() => setLine(id, v ? { pk: true, qty: Math.max(pack, Math.round(l.qty / pack) * pack) } : { pk: false })}
                                      className={`px-1 leading-5 ${!!l.pk === v ? "bg-brand text-white" : "hover:bg-canvas"}`}>{t}</button>
                                  ))}
                                </span>
                              )}
                              {/* 🎁: the free box opens beside the quantity (stays open while there is a free quantity). */}
                              {fi === "button" && (
                                <button type="button" data-testid="line-free-open" aria-pressed={l.free > 0 || freeOpen.has(id)} aria-label={`مجاني ${name}`} title="كمية مجانية"
                                  onClick={() => setFreeOpen((cur) => { const n = new Set(cur); if (n.has(id) && l.free === 0) n.delete(id); else n.add(id); return n; })}
                                  className={`inline-flex items-center gap-0.5 rounded px-1 leading-5 ${l.free > 0 ? "bg-emerald-50 font-semibold text-emerald-700" : "hover:bg-canvas"}`}>
                                  <Gift className="size-3" />{l.free > 0 ? l.free : ""}
                                </button>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1">
                              <button type="button" onClick={() => setLine(id, { qty: Math.max(0, l.qty - step) })} className="grid size-9 sm:size-7 shrink-0 place-items-center rounded-md border border-line hover:bg-canvas" aria-label="إنقاص"><Minus className="size-3" /></button>
                              {fi === "plus" ? (
                                // «10+2»: the paid quantity, then the free one after a plus.
                                <input data-testid="line-qty" data-kb="qty" onKeyDown={lineKeys(id, "qty")} aria-label={`كمية ${name}`} inputMode="text" dir="ltr" placeholder="10+2"
                                  value={qtyText.get(id) ?? (l.free > 0 ? `${l.qty}+${l.free}` : String(l.qty))}
                                  onChange={(e) => {
                                    const v = e.target.value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
                                    setQtyText((m) => new Map(m).set(id, v));
                                    const m = /^\s*(\d*)\s*(?:\+\s*(\d*))?\s*$/.exec(v);
                                    if (m) setLine(id, { qty: Math.round(Number(m[1]) || 0), free: Math.round(Number(m[2]) || 0) });
                                  }}
                                  onBlur={() => setQtyText((m) => { const n = new Map(m); n.delete(id); return n; })}
                                  className={`${small} min-w-14 px-1 text-center`} />
                              ) : (
                                <input data-testid="line-qty" data-kb="qty" onKeyDown={lineKeys(id, "qty")} aria-label={`كمية ${name}`} value={byCarton ? l.qty / pack : l.qty} onChange={(e) => setLine(id, { qty: Math.max(0, Math.round((Number(e.target.value) || 0) * (byCarton ? pack : 1))) })} inputMode="numeric" className={`${small} min-w-14 px-1 text-center`} />
                              )}
                              <button type="button" onClick={() => setLine(id, { qty: l.qty + step })} className="grid size-9 sm:size-7 shrink-0 place-items-center rounded-md border border-line hover:bg-canvas" aria-label="زيادة"><Plus className="size-3" /></button>
                            </div>
                            {/* What the stock holds (and, by the carton, the pieces this makes). */}
                            <div className={`mt-0.5 text-[10px] tabular-nums ${over ? "font-semibold text-red-600" : "text-muted"}`} data-testid="line-avail">
                              {byCarton && <span data-testid="line-pieces">= {l.qty} قطعة · </span>}متوفر {available(id)}
                            </div>
                            {fi === "button" && (l.free > 0 || freeOpen.has(id)) && <div className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-700"><Gift className="size-3.5" /> مجاني {freeInput}</div>}
                          </div>
                          {fi === "column" && (
                            <label className="text-[11px] font-semibold text-emerald-700">مجاني
                              <div className="mt-0.5">{freeInput}</div>
                            </label>
                          )}
                          <label className="text-[11px] text-muted">السعر
                            <input data-testid="line-price" data-kb="price" onKeyDown={lineKeys(id, "price")} value={l.price} onChange={(e) => setLine(id, { price: Math.max(0, Number(e.target.value.replace(/,/g, "")) || 0) })} inputMode="numeric" className={`mt-0.5 ${small}`} />
                          </label>
                          {/* This item's own discount: an amount off the line (the default in Settings) or a percentage. */}
                          <div className="text-[11px] text-muted">
                            <div className="flex items-center justify-between gap-1">
                              <span>الخصم</span>
                              <span className="inline-flex overflow-hidden rounded border border-line" role="group" aria-label="نوع الخصم">
                                {([["amount", "مبلغ"], ["pct", "%"], ["net", "صافي"]] as const).map(([k, t]) => (
                                  <button key={k} type="button" data-testid={`line-dk-${k}`} aria-pressed={(l.dk ?? "pct") === k} title={k === "net" ? "السعر بعد الخصم للقطعة — يُحسب الخصم منه" : undefined}
                                    onClick={() => setLine(id, k === "amount" ? { dk: "amount", amt: lineDisc(l), pct: 0 } : k === "net" ? { dk: "net", nu: l.qty > 0 ? Math.round((lineGross(l) - lineDisc(l)) / l.qty) : l.price, pct: 0, amt: 0 } : { dk: "pct", pct: linePct(l), amt: 0 })}
                                    className={`px-1.5 leading-5 ${(l.dk ?? "pct") === k ? "bg-brand text-white" : "hover:bg-canvas"}`}>{t}</button>
                                ))}
                              </span>
                            </div>
                            {l.dk === "net"
                              ? <input data-testid="line-net" data-kb="disc" onKeyDown={lineKeys(id, "disc")} aria-label={`سعر ${byId.get(id)?.name ?? ""} بعد الخصم`} value={l.nu ?? l.price} onChange={(e) => setLine(id, { nu: Math.max(0, Math.round(Number(e.target.value.replace(/,/g, "")) || 0)) })} inputMode="numeric" className={`mt-0.5 ${small}`} />
                              : l.dk === "amount"
                              ? <input data-testid="line-disc" data-kb="disc" onKeyDown={lineKeys(id, "disc")} aria-label={`خصم ${byId.get(id)?.name ?? ""} (مبلغ)`} value={l.amt ?? 0} onChange={(e) => setLine(id, { amt: Math.max(0, Math.round(Number(e.target.value.replace(/,/g, "")) || 0)) })} inputMode="numeric" className={`mt-0.5 ${small}`} />
                              : <input data-testid="line-pct" data-kb="disc" onKeyDown={lineKeys(id, "disc")} aria-label={`خصم ${byId.get(id)?.name ?? ""} (%)`} value={l.pct} onChange={(e) => setLine(id, { pct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} inputMode="decimal" className={`mt-0.5 ${small}`} />}
                          </div>
                        </div>
                        {fi === "row" && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><Gift className="size-3.5" /> مجاني Free</span>
                            {freeInput}
                          </div>
                        )}
                        {info && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {fi === "fold" && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><Gift className="size-3.5" /> مجاني {freeInput}</span>}
                            <input value={l.note} onChange={(e) => setLine(id, { note: e.target.value })} placeholder="ملاحظة على المادة…" aria-label={`ملاحظة ${name}`} data-testid="line-note" className={`${box} min-w-24 flex-1`} />
                          </div>
                        )}
                        {info && prefs?.lots && (() => {
                          const ls = itemLots(id);
                          if (!ls.length) return null;
                          const today = todayYmd();
                          return (
                            <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted">اللوت
                              <select value={l.lot ?? ""} onChange={(e) => setLine(id, { lot: e.target.value || undefined })} data-testid="line-lot" aria-label={`لوت ${name}`} className={`${box} min-w-0 flex-1`}>
                                <option value="">تلقائي — الأقرب انتهاءً أولاً</option>
                                {ls.map((x) => <option key={x.id} value={x.id}>{x.lot} · المتوفر {x.balance}{x.expiry ? ` · ${x.expiry}` : ""}{x.expiry && x.expiry < today ? " (منتهية)" : ""}</option>)}
                              </select>
                            </label>
                          );
                        })()}
                        {info && lp && (() => {
                          const same = !lpDiff;
                          return (
                            <p className={`mt-1.5 flex flex-wrap items-center gap-1 text-[11px] ${same ? "text-muted" : "text-violet-700"}`} data-testid="line-last-price">
                              <History className="size-3" /> آخر سعر لهذا المختبر: <b className="tabular-nums">{money(lp.price)}</b>{lp.pct ? ` (خصم ${lp.pct}%)` : ""} · {lp.date}
                              {!same && <button type="button" onClick={() => setLine(id, { price: lp.price, pct: lp.pct, dk: "pct" })} className="rounded border border-violet-300 px-1.5 font-semibold hover:bg-violet-50">اعتماده</button>}
                            </p>
                          );
                        })()}
                        {info && typed && it && (() => {
                          const it2 = it;
                          return (
                            <p className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px] text-amber-800" data-testid="line-price-change">
                              السعر في هذه الفاتورة: من <b className="tabular-nums">{money(base)}</b> إلى <b className="tabular-nums">{money(l.price)}</b>
                              {l.price !== Number(it2.price) && <button type="button" onClick={() => adoptPrice(id)} data-testid="line-adopt-price" className="rounded border border-amber-300 px-1.5 font-semibold hover:bg-amber-50">اعتماده كسعر بيع للمادة</button>}
                            </p>
                          );
                        })()}
                        {showCost && byId.get(id) && l.qty + l.free > 0 && (() => {
                          const c = Number(byId.get(id)!.cost) || 0;
                          const unitNet = l.qty > 0 ? (lineGross(l) - lineDisc(l)) / l.qty : l.price * (1 - linePct(l) / 100);
                          const pct = unitNet > 0 ? Math.round(((unitNet - c) / unitNet) * 1000) / 10 : null;
                          return <p className="mt-1 text-[11px] text-muted" data-testid="line-margin">الكلفة {money(c)} · الربح {money(lineGross(l) - lineDisc(l) - costOf(id))}{pct != null ? ` (${pct}% من البيع)` : ""}</p>;
                        })()}
                        {info && under && (
                          <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-amber-700" data-testid="line-below-cost"><AlertTriangle className="size-3.5" /> السعر بعد الخصم أقل من الكلفة ({money(Number(byId.get(id)?.cost) || 0)})</p>
                        )}
                        {overCapOf(id) && (
                          <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-amber-700" data-testid="line-over-cap"><AlertTriangle className="size-3.5" /> الخصم {linePct(l)}% أعلى من الحد ({prefs?.maxDiscountPct}%)</p>
                        )}
                        {over && (
                          <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-600"><AlertTriangle className="size-3.5" /> المتوفر في المخزن {available(id)} فقط</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {prefs?.lineSummary && chosen.length > 0 && (() => {
                const ls = chosen.map((id) => lines.get(id)!);
                const qty = ls.reduce((a, l) => a + l.qty, 0), free = ls.reduce((a, l) => a + l.free, 0);
                return (
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-canvas px-3 py-2 text-xs" data-testid="board-summary">
                    <span>المواد <b className="tabular-nums">{chosen.length}</b></span>
                    <span>الكمية <b className="tabular-nums" data-testid="summary-qty">{qty}</b></span>
                    <span>المجاني <b className="tabular-nums text-emerald-700" data-testid="summary-free">{free}</b></span>
                    <span>الخصومات <b className="tabular-nums text-red-600" data-testid="summary-disc">{money(totals.disc - totals.free)}</b></span>
                    {showCost && <span>الربح <b className={`tabular-nums ${boardProfit < 0 ? "text-red-600" : "text-emerald-700"}`}>{money(boardProfit)}</b></span>}
                  </div>
                );
              })()}
              {chosen.length > 0 && (
                <div className="mt-4 overflow-hidden rounded-xl border border-line text-sm" data-testid="board-totals">
                  <div className="flex justify-between px-3 py-1.5"><span className="text-muted">الإجمالي</span><b className="tabular-nums">{money(totals.gross)}</b></div>
                  {/* What the free items take off, then the discount itself — two rows, never added together. */}
                  {totals.free > 0 && <div className="flex justify-between px-3 py-1.5" data-testid="board-free-disc"><span className="text-muted">{prefs.freeDiscLabel}</span><b className="tabular-nums text-emerald-700">− {money(totals.free)}</b></div>}
                  {totals.disc - totals.free > 0 && <div className="flex justify-between px-3 py-1.5" data-testid="board-disc"><span className="text-muted">{prefs.discLabel}</span><b className="tabular-nums text-red-600">− {money(totals.disc - totals.free)}</b></div>}
                  {totals.rounding > 0 && <div className="flex justify-between px-3 py-1 text-xs" data-testid="board-rounding"><span className="text-muted">منه التقريب</span><b className="tabular-nums">{money(totals.rounding)}</b></div>}
                  <div className="flex justify-between border-t border-line bg-brand-light/50 px-3 py-2 text-base"><span className="font-bold">الصافي</span><b className="tabular-nums text-brand-dark" data-testid="board-net">{money(totals.net)} {CURRENCY}</b></div>
                  {showCost && <div className="flex justify-between border-t border-line px-3 py-1.5 text-xs"><span className="text-muted">ربح الفاتورة (لا يُطبع)</span><b className={`tabular-nums ${boardProfit < 0 ? "text-red-600" : "text-emerald-700"}`} data-testid="board-profit">{money(boardProfit)}</b></div>}
                </div>
              )}
              {/* Cash or credit, and the lab's account */}
              {prefs.credit && !isQuote && chosen.length > 0 && (
                <BoardPayBox pay={pay} setPay={setPay} account={account} due={due} setDue={setDue} setDueTouched={setDueTouched}
                  date={date} creditDays={prefs.creditDays} editing={!!editId} savedCredit={saved?.pay === "credit"}
                  paidNow={paidNow} setPaidNow={setPaidNow} paidTyped={paidTyped} net={totals.net} paidPart={paidPart} owedPart={owedPart} />
              )}
              {chosen.length > 0 && (prefs.boardPrintButton || ((prefs.boardWhatsApp || prefs.boardPdf) && !isQuote)) && (
                <div className="mt-4 flex gap-2" data-testid="board-bottom-actions">
                  {prefs.boardPrintButton && (
                    <button type="button" onClick={onPrint} data-testid="board-print-bottom" className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">
                      <Printer className="size-4" /> طباعة {isQuote ? "عرض السعر" : "الفاتورة"}
                    </button>
                  )}
                  {prefs.boardPdf && !isQuote && (
                    <button type="button" onClick={onPdf} disabled={!!pdfBusy} data-testid="board-pdf" title="يحفظ الفاتورة وينزّلها ملف PDF" className="inline-flex items-center justify-center gap-1 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold hover:bg-canvas disabled:opacity-60">
                      <Download className="size-4" /> {pdfBusy === "pdf" ? "…" : "PDF"}
                    </button>
                  )}
                  {prefs.boardWhatsApp && !isQuote && (
                    <button type="button" onClick={onWhatsApp} disabled={!!pdfBusy} data-testid="board-whatsapp" title="يحفظ الفاتورة ويرسلها ملف PDF إلى المختبر على واتساب" className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 px-4 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60">
                      <MessageCircle className="size-4" /> {pdfBusy === "wa" ? "جارٍ التجهيز…" : "واتساب"}
                    </button>
                  )}
                </div>
              )}
              {short.length > 0 && (
                <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{short.length} مادة تتجاوز المتوفر في المخزن — عدّل الكمية قبل الحفظ.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Phone / tablet: the total and «حفظ» always at hand. */}
      {chosen.length > 0 && (
        <>
          <div className="no-print h-16 lg:hidden" />
          <div className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-surface/95 px-4 py-2.5 backdrop-blur lg:hidden" data-testid="board-mobile-bar">
            <div className="flex-1 leading-tight"><div className="text-[11px] text-muted">{chosen.length} مادة · الصافي</div><div className="font-bold tabular-nums text-brand-dark">{money(totals.net)} {CURRENCY}</div></div>
            <button onClick={onSave} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold"><Save className="size-4" /> حفظ</button>
            <button onClick={onPrint} className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white"><Printer className="size-4" /> طباعة</button>
          </div>
        </>
      )}

      {/* ── Printable invoice ───────────────────────────────────────────────── */}
      <BoardInvoicePreview
        settings={settings} prefs={prefs} isQuote={isQuote} paper={paper} credit={credit} pay={pay} due={due}
        time={prefs.printTime && !isQuote ? saved?.created_at ?? clock : null}
        prevDebt={boardPrev} paidPart={paidPart} owedPart={owedPart}
        sale={{
          sale_no: saved?.sale_no ?? 0,
          sale_ref: isQuote ? quote?.quote_ref ?? "—" : saved ? saleRef(saved) : "—",
          sale_date: date,
          lab_name: lab.trim() || "—",
          lab_phone: phone || null,
          lab_address: city || null,
          gross_total: totals.gross,
          discount_total: totals.disc,
          free_value: totals.free,
          net_total: totals.net,
          rounding: totals.rounding,
          notes: notes.trim() || null,
          status: "done",
          rep: rep || null,
          lines: previewLines,
        }}
      />
    </div>
  );
}

export default function StationBoardPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted">جارٍ التحميل…</div>}>
      <OrderBoard />
    </Suspense>
  );
}
