"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ReportsHub, type ReportTab } from "@/components/accounts/ReportsHub";

const TABS: ReportTab[] = ["sales", "labs", "devices", "debts", "reps", "stock"];

function Hub() {
  const q = useSearchParams().get("tab");
  return <ReportsHub tab={TABS.includes(q as ReportTab) ? (q as ReportTab) : "sales"} />;
}

/** «التقارير» — the accounts station's reports in tabs (?tab=sales|labs|devices|debts|reps|stock). */
export default function ReportsPage() {
  return <Suspense fallback={null}><Hub /></Suspense>;
}
