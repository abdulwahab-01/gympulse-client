"use client";

import { useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  formatCurrency,
  lastDayOfMonth,
  pad2,
  toDateStr,
  type ExpenseRecord,
  type InvoiceItemRecord,
  type InvoiceRecord,
  type PaymentRecord,
} from "@/lib/gym-helpers";

interface ReportsWorkspaceProps {
  gymName: string;
  todayStr: string;
  payments: PaymentRecord[];
  invoices: InvoiceRecord[];
  expenses: ExpenseRecord[];
  totalMemberDues: number;
}

type PeriodMode =
  | "current_month"
  | "previous_month"
  | "this_year"
  | "all"
  | "custom";

function escapeCsv(val: string | number): string {
  return `"${String(val ?? "").replace(/"/g, '""')}"`;
}

function allocatePayment(
  p: PaymentRecord,
  itemsByInvoice: Map<string, InvoiceItemRecord[]>
) {
  const amt = Number(p.amount || 0);
  const items = p.invoice_id ? itemsByInvoice.get(p.invoice_id) || [] : [];
  const itemsSum = items.reduce((s, it) => s + Number(it.amount || 0), 0);

  let reg = 0;
  let gymOnly = 0;
  let ptMorning = 0;
  let ptEvening = 0;
  let classMorning = 0;

  if (items.length > 0 && itemsSum > 0) {
    for (const it of items) {
      const share = amt * (Number(it.amount || 0) / itemsSum);
      if (it.item_type === "registration") reg += share;
      else if (it.item_type === "pt_morning") ptMorning += share;
      else if (it.item_type === "pt_evening") ptEvening += share;
      else if (it.item_type === "class_morning") classMorning += share;
      else gymOnly += share;
    }
  } else if (p.payment_type === "class") {
    classMorning += amt;
  } else if (p.payment_type === "pt" && p.trainer_shift === "evening") {
    ptEvening += amt;
  } else if (p.payment_type === "pt") {
    ptMorning += amt;
  } else {
    gymOnly += amt;
  }

  return { reg, gymOnly, ptMorning, ptEvening, classMorning, total: amt };
}

export function ReportsWorkspace({
  gymName,
  todayStr,
  payments,
  invoices,
  expenses,
  totalMemberDues,
}: ReportsWorkspaceProps) {
  const [curY, curM] = todayStr.split("-").map(Number);
  const curMonthStart = `${curY}-${pad2(curM)}-01`;
  const curMonthEnd = `${curY}-${pad2(curM)}-${pad2(lastDayOfMonth(curY, curM))}`;

  const [mode, setMode] = useState<PeriodMode>("current_month");
  const [customFrom, setCustomFrom] = useState(curMonthStart);
  const [customTo, setCustomTo] = useState(curMonthEnd);

  const itemsByInvoice = useMemo(() => {
    const map = new Map<string, InvoiceItemRecord[]>();
    for (const inv of invoices) {
      map.set(inv.id, inv.invoice_items || []);
    }
    return map;
  }, [invoices]);

  const { start, end, label } = useMemo(() => {
    if (mode === "current_month") {
      return {
        start: curMonthStart,
        end: curMonthEnd,
        label: new Date(Date.UTC(curY, curM - 1, 1)).toLocaleString("en-US", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }),
      };
    }
    if (mode === "previous_month") {
      const py = curM === 1 ? curY - 1 : curY;
      const pm = curM === 1 ? 12 : curM - 1;
      return {
        start: `${py}-${pad2(pm)}-01`,
        end: `${py}-${pad2(pm)}-${pad2(lastDayOfMonth(py, pm))}`,
        label: new Date(Date.UTC(py, pm - 1, 1)).toLocaleString("en-US", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }),
      };
    }
    if (mode === "this_year") {
      return {
        start: `${curY}-01-01`,
        end: `${curY}-12-31`,
        label: `Year ${curY}`,
      };
    }
    if (mode === "custom") {
      return {
        start: customFrom || "1970-01-01",
        end: customTo || "2999-12-31",
        label: `${customFrom || "Start"} to ${customTo || "End"}`,
      };
    }
    return { start: "1970-01-01", end: "2999-12-31", label: "All Time" };
  }, [mode, curY, curM, curMonthStart, curMonthEnd, customFrom, customTo]);

  const calc = useMemo(() => {
    const periodPayments = payments.filter((p) => {
      const d = toDateStr(p.paid_on, "");
      return d >= start && d <= end;
    });
    const periodExpenses = expenses.filter((e) => {
      const d = toDateStr(e.expense_date, "");
      return d >= start && d <= end;
    });
    const periodInvoices = invoices.filter((inv) => {
      const d = toDateStr(inv.billing_date, "");
      return d >= start && d <= end;
    });

    let regRevenue = 0;
    let gymOnlyRevenue = 0;
    let ptMorning = 0;
    let ptEvening = 0;
    let classMorning = 0;
    let totalCompleted = 0;
    let completedCount = 0;
    let reversedTotal = 0;
    let reversedCount = 0;
    const methodMap: Record<string, number> = {};

    for (const p of periodPayments) {
      if ((p.status || "completed") !== "completed") {
        reversedTotal += Number(p.amount || 0);
        reversedCount += 1;
        continue;
      }
      const alloc = allocatePayment(p, itemsByInvoice);
      regRevenue += alloc.reg;
      gymOnlyRevenue += alloc.gymOnly;
      ptMorning += alloc.ptMorning;
      ptEvening += alloc.ptEvening;
      classMorning += alloc.classMorning;
      totalCompleted += alloc.total;
      completedCount += 1;

      const mKey = (p.payment_method || "cash").toLowerCase();
      methodMap[mKey] = (methodMap[mKey] || 0) + alloc.total;
    }

    const totalExpenses = periodExpenses.reduce(
      (s, e) => s + Number(e.amount || 0),
      0
    );
    const gymRevenue = regRevenue + gymOnlyRevenue;
    const morningTraining = ptMorning + classMorning;
    const totalPtAndClass = morningTraining + ptEvening;
    const gymNetProfit = gymRevenue - totalExpenses;
    const combinedNet = totalCompleted - totalExpenses;

    let unpaidInvoicesBalance = 0;
    let voidedInvoicesCount = 0;
    for (const inv of periodInvoices) {
      if (inv.status === "void") {
        voidedInvoicesCount += 1;
        continue;
      }
      unpaidInvoicesBalance += Math.max(0, inv.total_amount - inv.paid_amount);
    }

    const expByCat: Record<string, number> = {};
    for (const e of periodExpenses) {
      const cat = e.category || "Other";
      expByCat[cat] = (expByCat[cat] || 0) + Number(e.amount || 0);
    }

    return {
      regRevenue,
      gymOnlyRevenue,
      gymRevenue,
      ptMorning,
      ptEvening,
      classMorning,
      morningTraining,
      totalPtAndClass,
      totalCompleted,
      completedCount,
      reversedTotal,
      reversedCount,
      totalExpenses,
      gymNetProfit,
      combinedNet,
      unpaidInvoicesBalance,
      voidedInvoicesCount,
      methodTotals: Object.entries(methodMap).sort((a, b) => b[1] - a[1]),
      expByCat: Object.entries(expByCat).sort((a, b) => b[1] - a[1]),
    };
  }, [payments, expenses, invoices, start, end, itemsByInvoice]);

  const monthlyTrend = useMemo(() => {
    const map = new Map<
      string,
      { month: string; gym: number; ptClass: number; total: number; expenses: number }
    >();
    const ensure = (key: string) => {
      let row = map.get(key);
      if (!row) {
        row = { month: key, gym: 0, ptClass: 0, total: 0, expenses: 0 };
        map.set(key, row);
      }
      return row;
    };

    for (const p of payments) {
      if ((p.status || "completed") !== "completed") continue;
      const mKey = toDateStr(p.paid_on, "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(mKey)) continue;
      const alloc = allocatePayment(p, itemsByInvoice);
      const row = ensure(mKey);
      row.gym += alloc.reg + alloc.gymOnly;
      row.ptClass += alloc.ptMorning + alloc.ptEvening + alloc.classMorning;
      row.total += alloc.total;
    }

    for (const e of expenses) {
      const mKey = toDateStr(e.expense_date, "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(mKey)) continue;
      ensure(mKey).expenses += Number(e.amount || 0);
    }

    return Array.from(map.values())
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, 12);
  }, [payments, expenses, itemsByInvoice]);

  const handleExportCsv = () => {
    const rows = [
      ["Report Period", label],
      ["Gym Membership Revenue (Rs)", calc.gymOnlyRevenue.toFixed(2)],
      ["Registration Fee Revenue (Rs)", calc.regRevenue.toFixed(2)],
      ["Total Gym Revenue excl. PT/Class (Rs)", calc.gymRevenue.toFixed(2)],
      ["Morning PT Revenue (Rs)", calc.ptMorning.toFixed(2)],
      ["Morning Class Revenue (Rs)", calc.classMorning.toFixed(2)],
      ["Evening PT Revenue (Rs)", calc.ptEvening.toFixed(2)],
      ["Combined Gross Revenue — All Completed Payments (Rs)", calc.totalCompleted.toFixed(2)],
      ["Total Expenses (Rs)", calc.totalExpenses.toFixed(2)],
      ["Gym Net Profit — excl. PT/Class (Rs)", calc.gymNetProfit.toFixed(2)],
      ["Combined Net — All Payments minus Expenses (Rs)", calc.combinedNet.toFixed(2)],
      ["Reversed / Voided Payments Excluded (Rs)", calc.reversedTotal.toFixed(2)],
      ["Unpaid Invoice Balances in Period (Rs)", calc.unpaidInvoicesBalance.toFixed(2)],
      ["Total Member Dues Overall (Rs)", totalMemberDues.toFixed(2)],
    ];
    const csv = rows.map((r) => r.map(escapeCsv).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${gymName.replace(/\s+/g, "-").toLowerCase()}-profit-report-${label
      .replace(/\s+/g, "-")
      .toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-emerald-500" />
            Reports & Profit
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Period: <strong className="text-foreground">{label}</strong> • Calculated strictly from completed payments (Owner only).
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border bg-card hover:bg-muted"
        >
          <Download className="h-3.5 w-3.5" />
          Export Report CSV
        </button>
      </div>

      {/* Period Picker */}
      <div className="rounded-xl border bg-card/70 p-3.5 flex flex-wrap items-center gap-2 text-xs">
        {[
          { id: "current_month" as const, label: "Current Month" },
          { id: "previous_month" as const, label: "Previous Month" },
          { id: "this_year" as const, label: "This Year" },
          { id: "all" as const, label: "All Time" },
          { id: "custom" as const, label: "Custom Range" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMode(tab.id)}
            className={`px-3 py-1.5 rounded-lg border font-medium transition-colors ${
              mode === tab.id
                ? "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold"
                : "bg-background hover:bg-muted text-muted-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}

        {mode === "custom" && (
          <div className="flex flex-wrap items-center gap-2 ml-2">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-2.5 py-1.5 border rounded-lg bg-background"
            />
            <span className="text-muted-foreground">to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-2.5 py-1.5 border rounded-lg bg-background"
            />
          </div>
        )}
      </div>

      {/* Primary Profit KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-1">
          <div className="text-[11px] uppercase font-semibold text-emerald-500">
            Gym Revenue (Excl. PT/Class)
          </div>
          <div className="text-2xl font-extrabold text-emerald-500">
            {formatCurrency(calc.gymRevenue)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Gym: {formatCurrency(calc.gymOnlyRevenue)} • Reg: {formatCurrency(calc.regRevenue)}
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 space-y-1">
          <div className="text-[11px] uppercase font-semibold text-rose-400">
            Gym Expenses
          </div>
          <div className="text-2xl font-extrabold text-rose-400">
            {formatCurrency(calc.totalExpenses)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Tracked separately from invoices
          </div>
        </div>

        <div className="rounded-xl border border-teal-500/35 bg-teal-500/5 p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] uppercase font-semibold text-teal-400">
            <span>Gym Net Profit</span>
            {calc.gymNetProfit >= 0 ? (
              <TrendingUp className="h-4 w-4 text-emerald-500" />
            ) : (
              <TrendingDown className="h-4 w-4 text-rose-400" />
            )}
          </div>
          <div
            className={`text-2xl font-extrabold ${
              calc.gymNetProfit >= 0 ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {formatCurrency(calc.gymNetProfit)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Gym Revenue − Expenses
          </div>
        </div>

        <div className="rounded-xl border bg-card/70 p-4 space-y-1">
          <div className="text-[11px] uppercase font-semibold text-muted-foreground">
            Combined Gross Revenue
          </div>
          <div className="text-2xl font-extrabold">
            {formatCurrency(calc.totalCompleted)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Combined Net: {formatCurrency(calc.combinedNet)} ({calc.completedCount} payments)
          </div>
        </div>
      </div>

      {/* Separate PT & Morning Class Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4">
          <div className="text-[11px] uppercase font-semibold text-cyan-400">
            Morning Training (PT + Class)
          </div>
          <div className="text-2xl font-bold mt-1">
            {formatCurrency(calc.morningTraining)}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            PT: {formatCurrency(calc.ptMorning)} • Class: {formatCurrency(calc.classMorning)}
          </div>
        </div>

        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4">
          <div className="text-[11px] uppercase font-semibold text-indigo-400">
            Evening Training (PT Only)
          </div>
          <div className="text-2xl font-bold mt-1">
            {formatCurrency(calc.ptEvening)}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            Excluded from Gym Net Profit
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="text-[11px] uppercase font-semibold text-amber-400">
            Total PT & Class
          </div>
          <div className="text-2xl font-bold mt-1">
            {formatCurrency(calc.totalPtAndClass)}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            Allocated from combined invoices
          </div>
        </div>
      </div>

      {/* Payment Methods, Expense Categories & Audit Integrity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-xl border bg-card/70 p-4 space-y-2.5">
          <h2 className="text-sm font-bold">Payments by Method</h2>
          {calc.methodTotals.length > 0 ? (
            <div className="space-y-1.5 text-xs">
              {calc.methodTotals.map(([method, amt]) => (
                <div key={method} className="flex justify-between">
                  <span className="capitalize text-muted-foreground">
                    {method.replace(/_/g, " ")}
                  </span>
                  <span className="font-semibold">{formatCurrency(amt)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No completed payments.</p>
          )}
        </div>

        <div className="rounded-xl border bg-card/70 p-4 space-y-2.5">
          <h2 className="text-sm font-bold">Expenses by Category</h2>
          {calc.expByCat.length > 0 ? (
            <div className="space-y-1.5 text-xs">
              {calc.expByCat.map(([cat, amt]) => (
                <div key={cat} className="flex justify-between">
                  <span className="text-muted-foreground">{cat}</span>
                  <span className="font-semibold text-rose-400">
                    -{formatCurrency(amt)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No expenses recorded.</p>
          )}
        </div>

        <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-4 space-y-2 text-xs">
          <div className="font-bold flex items-center gap-1.5 text-blue-400">
            <ShieldCheck className="h-4 w-4" />
            Financial Integrity Check
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Unpaid invoice balances ({label})</span>
            <span className="font-semibold text-amber-400">
              {formatCurrency(calc.unpaidInvoicesBalance)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Total member dues (overall)</span>
            <span className="font-semibold">{formatCurrency(totalMemberDues)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Voided invoices (excluded)</span>
            <span className="font-semibold">{calc.voidedInvoicesCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Reversed payments (excluded)</span>
            <span className="font-semibold text-rose-400">
              {calc.reversedCount} ({formatCurrency(calc.reversedTotal)})
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground pt-1 border-t">
            Unpaid balances, voided transactions, and expiry-date edits are never counted as received revenue.
          </p>
        </div>
      </div>

      {/* Monthly Trend Table */}
      <div className="rounded-xl border bg-card/70 overflow-hidden">
        <div className="p-4 border-b font-bold text-sm">
          Monthly Revenue & Profit History (latest 12 active months)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b bg-muted/30 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3">Month</th>
                <th className="p-3">Gym Revenue</th>
                <th className="p-3">PT & Class</th>
                <th className="p-3">Combined Revenue</th>
                <th className="p-3">Expenses</th>
                <th className="p-3">Gym Net Profit</th>
                <th className="p-3">Combined Net</th>
              </tr>
            </thead>
            <tbody>
              {monthlyTrend.length > 0 ? (
                monthlyTrend.map((row) => {
                  const gymNet = row.gym - row.expenses;
                  const combNet = row.total - row.expenses;
                  return (
                    <tr key={row.month} className="border-b hover:bg-muted/20 text-xs">
                      <td className="p-3 font-mono font-semibold">{row.month}</td>
                      <td className="p-3 text-emerald-500 font-semibold">
                        {formatCurrency(row.gym)}
                      </td>
                      <td className="p-3 text-cyan-400">
                        {formatCurrency(row.ptClass)}
                      </td>
                      <td className="p-3 font-semibold">
                        {formatCurrency(row.total)}
                      </td>
                      <td className="p-3 text-rose-400">
                        -{formatCurrency(row.expenses)}
                      </td>
                      <td
                        className={`p-3 font-bold ${
                          gymNet >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {formatCurrency(gymNet)}
                      </td>
                      <td
                        className={`p-3 font-semibold ${
                          combNet >= 0 ? "text-foreground" : "text-rose-400"
                        }`}
                      >
                        {formatCurrency(combNet)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="p-8 text-center text-xs text-muted-foreground"
                  >
                    No financial records yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
