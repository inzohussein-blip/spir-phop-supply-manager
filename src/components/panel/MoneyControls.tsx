"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Coins, Trash2, RotateCcw, Pencil } from "lucide-react";
import Link from "next/link";
import { Modal, field } from "@/components/ui/Modal";
import { addPayment, deletePayment, setLabAccount } from "@/app/actions/payments";
import { trashSales, restoreSale, purgeTrash } from "@/app/actions/sales";
import { updatePanelPrefs } from "@/app/actions/settings";
import { GOVERNORATES } from "@/lib/governorates";
import { DEFAULT_COLS, type ColPick } from "@/lib/invoice-cols";
import { ColumnsEditor } from "@/components/docs/ColumnsEditor";

const btn = "inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas disabled:opacity-60";

/** «دفعة»: a receipt from a lab (to one invoice first when `saleId` is given). */
export function PayButton({ labId, labName, saleId, suggest = 0, label = "دفعة" }: { labId: string; labName: string; saleId?: string; suggest?: number; label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(suggest > 0 ? String(suggest) : "");
  const [method, setMethod] = useState("cash");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btn} data-testid="pay-open"><Coins className="size-4" /> {label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`سند قبض — ${labName}`}>
        <div className="grid gap-3" data-testid="pay-dialog">
          <label className="text-sm">المبلغ<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" aria-label="المبلغ" className={`mt-1 ${field}`} /></label>
          <label className="text-sm">طريقة الدفع
            <select value={method} onChange={(e) => setMethod(e.target.value)} className={`mt-1 ${field}`}>
              <option value="cash">نقداً</option><option value="transfer">تحويل</option><option value="cheque">صك</option>
            </select>
          </label>
          <label className="text-sm">ملاحظة<input value={note} onChange={(e) => setNote(e.target.value)} className={`mt-1 ${field}`} /></label>
          <button
            type="button"
            disabled={pending}
            onClick={() => start(async () => {
              const r = await addPayment({ lab_id: labId, amount: Number(amount.replace(/,/g, "")), method, note, sale_id: saleId });
              if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
              toast.success("سُجّل سند القبض");
              setOpen(false); setAmount(""); setNote("");
              router.refresh();
            })}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            حفظ الدفعة
          </button>
        </div>
      </Modal>
    </>
  );
}

export function DeletePaymentButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label="حذف السند" className="text-muted hover:text-red-600"
      onClick={() => { if (confirm("حذف سند القبض؟")) start(async () => { await deletePayment(id); router.refresh(); }); }}>
      <Trash2 className="size-4" />
    </button>
  );
}

/** A lab's previous balance and credit limit. */
export function LabAccountFields({ id, opening, limit }: { id: string; opening: number; limit: number }) {
  const router = useRouter();
  const [o, setO] = useState(String(opening || ""));
  const [l, setL] = useState(String(limit || ""));
  const save = async () => { await setLabAccount(id, { opening_balance: Number(o) || 0, credit_limit: Number(l) || 0 }); router.refresh(); };
  return (
    <div className="flex gap-1">
      <input value={o} onChange={(e) => setO(e.target.value)} onBlur={save} placeholder="رصيد سابق" aria-label="رصيد سابق" inputMode="numeric" className="w-24 rounded-md border border-line bg-surface px-2 py-1 text-xs tabular-nums" />
      <input value={l} onChange={(e) => setL(e.target.value)} onBlur={save} placeholder="الحد الأعلى" aria-label="الحد الأعلى" inputMode="numeric" className="w-24 rounded-md border border-line bg-surface px-2 py-1 text-xs tabular-nums" />
    </div>
  );
}

/** Invoice page: edit (a valid invoice) and move to the trash (admin). */
export function InvoiceTools({ id, canEdit, canDelete }: { id: string; canEdit: boolean; canDelete: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <>
      {canEdit && <Link href={`/pos?edit=${id}`} className={btn} data-testid="sale-edit"><Pencil className="size-4" /> تعديل</Link>}
      {canDelete && (
        <button type="button" disabled={pending} data-testid="sale-trash" className={`${btn} text-red-600`}
          onClick={() => { if (confirm("نقل الفاتورة إلى سلة المحذوفات؟ ترجع منتجاتها إلى المخزن ويمكن استرجاعها.")) start(async () => { await trashSales([id]); toast.success("نُقلت إلى السلة"); router.push("/trash"); }); }}>
          <Trash2 className="size-4" /> حذف
        </button>
      )}
    </>
  );
}

export function TrashRowTools({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex gap-1">
      <button type="button" disabled={pending} data-testid="trash-restore" className={btn}
        onClick={() => start(async () => { const r = await restoreSale(id); if (!r.ok) toast.error(r.error ?? ""); else toast.success("استُرجعت الفاتورة"); router.refresh(); })}>
        <RotateCcw className="size-4" /> استرجاع
      </button>
      <button type="button" disabled={pending} aria-label="حذف نهائي" className={`${btn} text-red-600`}
        onClick={() => { if (confirm("حذف نهائي؟ لا يمكن التراجع.")) start(async () => { await purgeTrash(id); router.refresh(); }); }}>
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}
export function EmptyTrashButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} className={`${btn} text-red-600`}
      onClick={() => { if (confirm("إفراغ السلة نهائياً؟")) start(async () => { await purgeTrash(); router.refresh(); }); }}>
      <Trash2 className="size-4" /> إفراغ السلة
    </button>
  );
}

/** Settings: credit and trash days, stock and reports options, reps and commission, device defaults. */
export function PanelPrefsForm(props: {
  creditDays: number; trashDays: number; expiryWarnDays: number; stocktakeEveryDays: number; reorderCoverDays: number;
  reps: string[]; repRates: Record<string, number>; commissionBase: "net" | "profit"; serviceWarnDays: number; warrantyMonths: number; serviceMonths: number;
  letterValidDays: number; letterFromGov: string; letterQr: boolean; invoiceLots?: boolean; invoicePrevDebt?: boolean; invoiceFreeTotals?: boolean; invoicePhone?: "off" | "on" | "auto";
  invoiceCols?: ColPick[]; freeShow?: "line" | "column" | "plus"; discShow?: "auto" | "amount" | "pct" | "both" | "net"; printWords?: boolean; pageNumbers?: boolean; invoicePaper?: "A4" | "A5" | "80mm";
  suggestMargin?: boolean; defaultMargin?: number; belowCostPolicy?: "warn" | "block"; warnExpiredSale?: boolean;
}) {
  const nums = ["creditDays", "trashDays", "expiryWarnDays", "stocktakeEveryDays", "reorderCoverDays", "serviceWarnDays", "warrantyMonths", "serviceMonths", "letterValidDays"] as const;
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(nums.map((k) => [k, String(props[k])])));
  const [reps, setReps] = useState<string[]>(props.reps);
  const [rates, setRates] = useState<Record<string, string>>(Object.fromEntries(props.reps.map((r) => [r, String(props.repRates[r] ?? 0)])));
  const [base, setBase] = useState(props.commissionBase);
  const [rep, setRep] = useState("");
  const [pending, start] = useTransition();
  const labels: Record<(typeof nums)[number], string> = {
    creditDays: "مدة سداد الفاتورة الآجلة (يوم)", trashDays: "حذف ما في السلة بعد (يوم، 0 أبداً)", expiryWarnDays: "التنبيه قبل انتهاء الصلاحية (يوم)",
    stocktakeEveryDays: "تذكير الجرد كل (يوم، 0 بلا تذكير)", reorderCoverDays: "اقتراح الشراء يغطي (يوم)", serviceWarnDays: "التذكير قبل الصيانة (يوم)",
    warrantyMonths: "الضمان الافتراضي للقسم (شهر)", serviceMonths: "الصيانة الافتراضية كل (شهر)",
    letterValidDays: "مدة كتاب التخويل الجديد (يوم، 0 بلا نهاية)",
  };
  const [fromGov, setFromGov] = useState(props.letterFromGov);
  const [letterQr, setLetterQr] = useState(props.letterQr);
  const [invLots, setInvLots] = useState(!!props.invoiceLots);
  const [invPrev, setInvPrev] = useState(props.invoicePrevDebt !== false);
  const [invFree, setInvFree] = useState(!!props.invoiceFreeTotals);
  const [invPhone, setInvPhone] = useState<"off" | "on" | "auto">(props.invoicePhone ?? "off");
  const [cols, setCols] = useState<ColPick[]>(props.invoiceCols ?? DEFAULT_COLS);
  const [freeShow, setFreeShow] = useState(props.freeShow ?? "line");
  const [discShow, setDiscShow] = useState(props.discShow ?? "auto");
  const [words, setWords] = useState(!!props.printWords);
  const [pageNums, setPageNums] = useState(!!props.pageNumbers);
  const [paper, setPaper] = useState(props.invoicePaper ?? "A4");
  const [sugg, setSugg] = useState(props.suggestMargin !== false);
  const [margin, setMargin] = useState(String(props.defaultMargin ?? 25));
  const [below, setBelow] = useState<"warn" | "block">(props.belowCostPolicy === "block" ? "block" : "warn");
  const [expWarn, setExpWarn] = useState(props.warnExpiredSale !== false);
  const aria: Record<string, string> = { creditDays: "مدة السداد", trashDays: "مدة السلة", letterValidDays: "مدة كتاب التخويل" };
  return (
    <div className="grid gap-4" data-testid="panel-prefs">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {nums.map((k) => <label key={k} className="text-sm">{labels[k]}<input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} inputMode="numeric" aria-label={aria[k] ?? labels[k]} className={`mt-1 ${field}`} /></label>)}
      </div>
      <div className="rounded-xl border border-line p-3" data-testid="panel-reps">
        <div className="mb-2 text-sm font-semibold">المندوبون وعمولاتهم</div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <input value={rep} onChange={(e) => setRep(e.target.value)} placeholder="اسم المندوب" aria-label="اسم المندوب" className={`${field} w-48`} />
          <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm" onClick={() => {
            const r = rep.trim();
            // Settings keep up to 50 reps: a 51st would be dropped on saving without a word.
            if (r && !reps.includes(r) && reps.length >= 50) return void toast.error("الحد الأقصى 50 مندوباً — احذف مندوباً لا يعمل قبل إضافة غيره");
            if (r && !reps.includes(r)) { setReps([...reps, r]); setRates({ ...rates, [r]: "0" }); }
            setRep("");
          }}>إضافة</button>
          <label className="ms-auto text-sm">العمولة على
            <select value={base} onChange={(e) => setBase(e.target.value as "net" | "profit")} className="ms-1 rounded-lg border border-line px-2 py-1"><option value="net">صافي المبيعات</option><option value="profit">الربح</option></select>
          </label>
        </div>
        <ul className="flex flex-col gap-1 text-sm">
          {reps.map((r) => (
            <li key={r} className="flex items-center gap-2 rounded-lg bg-canvas px-2 py-1">
              <span className="flex-1">{r}</span>
              <input value={rates[r] ?? "0"} onChange={(e) => setRates({ ...rates, [r]: e.target.value })} inputMode="decimal" aria-label={`عمولة ${r}`} className="w-16 rounded-md border border-line px-2 py-0.5 text-center" /> %
              <button type="button" aria-label={`حذف ${r}`} className="text-muted hover:text-red-600" onClick={() => setReps(reps.filter((x) => x !== r))}><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line p-3 text-sm" data-testid="panel-letter-prefs">
        <span className="font-semibold">كتاب التخويل</span>
        <label>يبدأ من محافظة
          <select value={fromGov} onChange={(e) => setFromGov(e.target.value)} aria-label="محافظة البداية" className="ms-1 rounded-lg border border-line px-2 py-1">
            <option value="">—</option>{GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={letterQr} onChange={(e) => setLetterQr(e.target.checked)} aria-label="رمز التحقق في كتاب التخويل" /> رمز QR للتحقق</label>
        <span className="text-xs text-muted">نص الكتاب وعنوانه وخاتمته من «تخصيص التقارير ← كتاب التخويل» أدناه.</span>
      </div>
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line p-3 text-sm" data-testid="panel-entry-prefs">
        <span className="font-semibold">الاستلام والأسعار</span>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={sugg} onChange={(e) => setSugg(e.target.checked)} aria-label="اقتراح سعر البيع" /> اقتراح سعر البيع (لمنتج بلا سعر) = الشراء +
          <input value={margin} onChange={(e) => setMargin(e.target.value)} inputMode="numeric" aria-label="هامش الربح الافتراضي" className="w-14 rounded-md border border-line px-2 py-0.5 text-center" /> %</label>
        <label>سعر بيع أقل من الشراء
          <select value={below} onChange={(e) => setBelow(e.target.value as "warn" | "block")} aria-label="سعر بيع أقل من الشراء" className="ms-1 rounded-lg border border-line px-2 py-1"><option value="warn">تنبيه فقط</option><option value="block">منع الحفظ</option></select>
        </label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={expWarn} onChange={(e) => setExpWarn(e.target.checked)} aria-label="تنبيه بيع دفعة منتهية" /> تنبيه قبل بيع كمية من دفعة منتهية</label>
      </div>
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line p-3 text-sm" data-testid="panel-invoice-prefs">
        <span className="font-semibold">الفاتورة المطبوعة</span>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={invLots} onChange={(e) => setInvLots(e.target.checked)} aria-label="الإكسباير واللوت في الفاتورة" /> عمودا الإكسباير واللوت</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={invPrev} onChange={(e) => setInvPrev(e.target.checked)} aria-label="الديون السابقة تحت الإجمالي" /> الديون السابقة مع الإجمالي (تُضاف إلى «المجموع»)</label>
        <label className="flex items-center gap-1.5">هاتف الزبون
          <select value={invPhone} onChange={(e) => setInvPhone(e.target.value as "off" | "on" | "auto")} aria-label="هاتف الزبون في الفاتورة" className={`${field} w-auto py-1`}>
            <option value="off">مخفي</option><option value="auto">تلقائي (إن وُجد)</option><option value="on">ظاهر دائماً</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={invFree} onChange={(e) => setInvFree(e.target.checked)} aria-label="المجاني في مربع الإجمالي" /> المنتجات المجانية في مربع الإجمالي (عند الإيقاف: «مجاني» في سطرها فقط)</label>
        <label className="flex items-center gap-1.5">المجاني
          <select value={freeShow} onChange={(e) => setFreeShow(e.target.value as typeof freeShow)} aria-label="المجاني في الفاتورة المطبوعة" data-testid="panel-free-show" className={`${field} w-auto py-1`}>
            <option value="line">سطر مستقل «مجاني»</option><option value="column">عمود «المجاني»</option><option value="plus">في العدد (10 + 2)</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5">عمود الخصم
          <select value={discShow} onChange={(e) => setDiscShow(e.target.value as typeof discShow)} aria-label="عمود الخصم في الفاتورة المطبوعة" data-testid="panel-disc-show" className={`${field} w-auto py-1`}>
            <option value="auto">كما كُتب</option><option value="amount">المبلغ</option><option value="pct">النسبة %</option><option value="both">المبلغ والنسبة</option><option value="net">السعر بعد الخصم</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5">الورق
          <select value={paper} onChange={(e) => setPaper(e.target.value as typeof paper)} aria-label="ورق الفاتورة" data-testid="panel-paper" className={`${field} w-auto py-1`}>
            <option value="A4">A4</option><option value="A5">A5</option><option value="80mm">إيصال 80 ملم</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={words} onChange={(e) => setWords(e.target.checked)} aria-label="المبلغ كتابة" data-testid="panel-words" /> المبلغ كتابة تحت الإجمالي</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={pageNums} onChange={(e) => setPageNums(e.target.checked)} aria-label="أرقام الصفحات" /> أرقام الصفحات</label>
        <div className="basis-full max-w-md"><ColumnsEditor cols={cols} onChange={setCols} /></div>
        <span className="basis-full text-xs text-muted">إن ظهر رابط الصفحة والتاريخ في الورقة: في نافذة الطباعة ← «إعدادات إضافية» ← ألغِ «الرؤوس والتذييلات».</span>
      </div>
      <div>
        <button type="button" disabled={pending} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white"
          onClick={() => start(async () => {
            const r = await updatePanelPrefs({ ...Object.fromEntries(nums.map((k) => [k, Number(v[k])])), reps, repRates: Object.fromEntries(reps.map((x) => [x, Number(rates[x]) || 0])), commissionBase: base, letterFromGov: fromGov, letterQr, invoiceLots: invLots, invoicePrevDebt: invPrev, invoiceFreeTotals: invFree, invoicePhone: invPhone, invoiceCols: cols, freeShow, discShow, printWords: words, pageNumbers: pageNums, invoicePaper: paper, suggestMargin: sugg, defaultMargin: Number(margin) || 0, belowCostPolicy: below, warnExpiredSale: expWarn });
            if (r.ok) toast.success("حُفظ"); else toast.error(r.error ?? "");
          })}>
          حفظ
        </button>
      </div>
    </div>
  );
}
