"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Download,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  formatCurrency,
  formatDateDMY,
  formatDateTimePKT,
  formatMonthMY,
  toDateStr,
  type ExpenseRecord,
} from "@/lib/gym-helpers";

interface ExpensesWorkspaceProps {
  gymName: string;
  todayStr: string;
  initialExpenses: ExpenseRecord[];
}

function escapeCsv(val: string | number): string {
  return `"${String(val ?? "").replace(/"/g, '""')}"`;
}

export function ExpensesWorkspace({
  gymName,
  todayStr,
  initialExpenses,
}: ExpensesWorkspaceProps) {
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(initialExpenses);
  const [monthFilter, setMonthFilter] = useState(todayStr.slice(0, 7));
  const [allTime, setAllTime] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "cleared">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [showAdd, setShowAdd] = useState(false);
  const [deleting, setDeleting] = useState<ExpenseRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const [form, setForm] = useState({
    title: "",
    category: "Utilities",
    amount: "",
    expense_date: todayStr,
    is_paid: false,
  });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(
      () => setToast(null),
      toast.tone === "error" ? 4000 : 2500
    );
    return () => clearTimeout(t);
  }, [toast]);

  const periodFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((e) => {
      if (!allTime && monthFilter) {
        if (!toDateStr(e.expense_date, "").startsWith(monthFilter)) return false;
      }
      if (categoryFilter !== "all" && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        (e.title || "").toLowerCase().includes(q) ||
        (e.category || "").toLowerCase().includes(q)
      );
    });
  }, [expenses, allTime, monthFilter, categoryFilter, searchQuery]);

  const filtered = useMemo(() => {
    return periodFiltered.filter((e) => {
      const paid = Boolean(e.is_paid);
      if (statusFilter === "cleared" && !paid) return false;
      if (statusFilter === "pending" && paid) return false;
      return true;
    });
  }, [periodFiltered, statusFilter]);

  const summary = useMemo(() => {
    let total = 0;
    let clearedAmount = 0;
    let clearedCount = 0;
    let pendingAmount = 0;
    let pendingCount = 0;

    for (const e of periodFiltered) {
      const amt = Number(e.amount || 0);
      total += amt;
      if (e.is_paid) {
        clearedAmount += amt;
        clearedCount += 1;
      } else {
        pendingAmount += amt;
        pendingCount += 1;
      }
    }

    return {
      total,
      count: periodFiltered.length,
      clearedAmount,
      clearedCount,
      pendingAmount,
      pendingCount,
    };
  }, [periodFiltered]);

  const byCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of filtered) {
      const cat = e.category || "Other";
      map[cat] = (map[cat] || 0) + Number(e.amount || 0);
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filtered]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_expense",
          title: form.title,
          category: form.category,
          amount: Number(form.amount || 0),
          expense_date: form.expense_date,
          is_paid: form.is_paid,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setFormError(data.error || "Could not record expense.");
        return;
      }
      if (data.expense) {
        setExpenses((prev) =>
          [data.expense as ExpenseRecord, ...prev].sort((a, b) =>
            toDateStr(b.expense_date).localeCompare(toDateStr(a.expense_date))
          )
        );
      }
      setShowAdd(false);
      setForm({
        title: "",
        category: "Utilities",
        amount: "",
        expense_date: todayStr,
        is_paid: false,
      });
      setToast({
        tone: "success",
        text: form.is_paid ? "Saved & Cleared" : "Saved",
      });
    } catch {
      setFormError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePaid = async (exp: ExpenseRecord) => {
    const nextPaid = !Boolean(exp.is_paid);
    setBusyId(exp.id);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_expense_paid",
          expense_id: exp.id,
          is_paid: nextPaid,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setToast({
          tone: "error",
          text: data.error || "Could not update expense status.",
        });
        return;
      }
      const updated = (data.expense || {
        ...exp,
        is_paid: nextPaid,
        paid_at: nextPaid ? new Date().toISOString() : null,
      }) as ExpenseRecord;
      setExpenses((prev) =>
        prev.map((x) => (x.id === updated.id ? updated : x))
      );
      setToast({
        tone: "success",
        text: nextPaid ? `Cleared — ${exp.title}` : `Marked Pending — ${exp.title}`,
      });
    } catch {
      setToast({ tone: "error", text: "Network error. Please try again." });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleting) return;
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete_expense",
          expense_id: deleting.id,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setFormError(data.error || "Could not delete expense.");
        return;
      }
      setExpenses((prev) => prev.filter((x) => x.id !== deleting.id));
      setDeleting(null);
      setToast({ tone: "success", text: "Deleted" });
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Date",
      "Title",
      "Category",
      "Amount (Rs)",
      "Status",
      "Cleared At",
    ];
    const rows = filtered.map((e) =>
      [
        formatDateDMY(e.expense_date),
        e.title || "",
        e.category || "Other",
        Number(e.amount || 0),
        e.is_paid ? "Cleared" : "Pending",
        e.paid_at ? formatDateTimePKT(e.paid_at) : "",
      ]
        .map(escapeCsv)
        .join(",")
    );
    const csv = [headers.map(escapeCsv).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${gymName.replace(/\s+/g, "-").toLowerCase()}-expenses-${
      allTime ? "all" : formatMonthMY(monthFilter)
    }.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Receipt className="h-6 w-6 text-rose-400" />
            Expenses
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Track monthly gym bills and click <strong>Clear</strong> once paid (Owner only).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border bg-card hover:bg-muted"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError("");
              setShowAdd(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-rose-500 text-white hover:bg-rose-400"
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
          <div className="text-[11px] uppercase font-semibold text-rose-400">
            Total Expenses
          </div>
          <div className="text-2xl font-extrabold text-rose-400 mt-1">
            {formatCurrency(summary.total)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {summary.count} entries ({allTime ? "All Time" : formatMonthMY(monthFilter)})
          </div>
        </div>

        <div className="rounded-xl border border-green-500/35 bg-green-500/10 p-4">
          <div className="text-[11px] uppercase font-semibold text-green-700 dark:text-green-400">
            Cleared (Paid)
          </div>
          <div className="text-2xl font-extrabold text-green-700 dark:text-green-400 mt-1">
            {formatCurrency(summary.clearedAmount)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {summary.clearedCount}{" "}
            {summary.clearedCount === 1 ? "expense paid" : "expenses paid"}
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="text-[11px] uppercase font-semibold text-amber-400">
            Pending (Unpaid)
          </div>
          <div className="text-2xl font-extrabold text-amber-400 mt-1">
            {formatCurrency(summary.pendingAmount)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {summary.pendingCount}{" "}
            {summary.pendingCount === 1 ? "expense pending" : "expenses pending"}
          </div>
        </div>
      </div>

      {/* Category Chips */}
      {byCategory.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] uppercase font-semibold text-muted-foreground">
            By Category:
          </span>
          {byCategory.map(([cat, amt]) => (
            <span
              key={cat}
              className="px-2.5 py-1 rounded-lg border bg-card/70"
            >
              {cat}: <strong>{formatCurrency(amt)}</strong>
            </span>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="rounded-xl border bg-card/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1">
            {[
              { id: "all" as const, label: `All (${summary.count})` },
              { id: "pending" as const, label: `Pending (${summary.pendingCount})` },
              { id: "cleared" as const, label: `Cleared (${summary.clearedCount})` },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                  statusFilter === chip.id
                    ? chip.id === "cleared"
                      ? "bg-green-600 text-white border-green-600 font-semibold"
                      : chip.id === "pending"
                      ? "bg-amber-500 text-zinc-950 border-amber-500 font-semibold"
                      : "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold"
                    : "bg-background hover:bg-muted text-muted-foreground"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <input
            type="month"
            value={monthFilter}
            disabled={allTime}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-2.5 py-1.5 border rounded-lg bg-background disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => setAllTime((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border font-medium ${
              allTime
                ? "bg-blue-500 text-white border-blue-500"
                : "bg-background hover:bg-muted text-muted-foreground"
            }`}
          >
            All Time
          </button>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 border rounded-lg bg-background"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search expense title..."
            className="w-full pl-9 pr-8 py-1.5 text-xs border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-rose-500/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border bg-card/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b bg-muted/30 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Title</th>
                <th className="p-3">Category</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length > 0 ? (
                filtered.map((exp) => {
                  const isPaid = Boolean(exp.is_paid);
                  return (
                    <tr
                      key={exp.id}
                      className={`border-b transition-colors ${
                        isPaid
                          ? "bg-green-500/5 hover:bg-green-500/10"
                          : "hover:bg-muted/20"
                      }`}
                    >
                      <td className="p-3 font-mono text-xs">
                        {formatDateDMY(exp.expense_date, "—")}
                      </td>
                      <td className="p-3 font-semibold">{exp.title}</td>
                      <td className="p-3 text-xs text-muted-foreground">
                        <span className="px-2 py-0.5 rounded bg-muted border">
                          {exp.category || "Other"}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-rose-400">
                        -{formatCurrency(exp.amount)}
                      </td>
                      <td className="p-3 text-xs">
                        {isPaid ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border border-green-500/35 bg-green-500/15 text-green-700 dark:text-green-400">
                              <Check className="h-3 w-3" />
                              Cleared
                            </span>
                            {exp.paid_at && (
                              <div className="text-[10px] text-muted-foreground">
                                {formatDateTimePKT(exp.paid_at)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border border-amber-500/35 bg-amber-500/15 text-amber-400">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === exp.id}
                            onClick={() => handleTogglePaid(exp)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors disabled:opacity-50 ${
                              isPaid
                                ? "border-border text-muted-foreground hover:bg-muted"
                                : "bg-green-600 text-white border-green-600 hover:bg-green-500"
                            }`}
                          >
                            {isPaid ? (
                              <>
                                <RotateCcw className="h-3 w-3" />
                                Undo
                              </>
                            ) : (
                              <>
                                <Check className="h-3 w-3" />
                                {busyId === exp.id ? "..." : "Clear"}
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setFormError("");
                              setDeleting(exp);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-rose-500/30 text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={6}
                    className="p-10 text-center text-sm text-muted-foreground"
                  >
                    No expenses match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Modal */}
      {showAdd && (
        <div
          onClick={() => setShowAdd(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border bg-card p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="font-bold text-base">Record Gym Expense</h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1 rounded border hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="space-y-3">
              {formError && (
                <div className="p-2.5 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg">
                  {formError}
                </div>
              )}
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Expense Title *
                </span>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Electricity Bill, Rent, Trainer Salary"
                  className="w-full p-2 text-xs border rounded-lg bg-background"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Category
                  </span>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                    className="w-full p-2 text-xs border rounded-lg bg-background"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Amount (Rs.) *
                  </span>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.amount}
                    onChange={(e) =>
                      setForm({ ...form, amount: e.target.value })
                    }
                    placeholder="5000"
                    className="w-full p-2 text-xs border rounded-lg bg-background"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Date *
                </span>
                <input
                  type="date"
                  required
                  value={form.expense_date}
                  onChange={(e) =>
                    setForm({ ...form, expense_date: e.target.value })
                  }
                  className="w-full p-2 text-xs border rounded-lg bg-background"
                />
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_paid}
                  onChange={(e) =>
                    setForm({ ...form, is_paid: e.target.checked })
                  }
                />
                Already paid (mark as Cleared)
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 text-xs border rounded-lg hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-500 text-white hover:bg-rose-400 disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleting && (
        <div
          onClick={() => setDeleting(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border bg-card p-5 shadow-2xl space-y-4"
          >
            <h2 className="font-bold text-base">Delete Expense?</h2>
            <p className="text-xs text-muted-foreground">
              Remove <strong>{deleting.title}</strong> (
              {formatCurrency(deleting.amount)}) dated{" "}
              {formatDateDMY(deleting.expense_date)}? Profit reports will update
              immediately.
            </p>
            {formError && (
              <div className="p-2.5 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg">
                {formError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="px-4 py-2 text-xs border rounded-lg hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleDeleteConfirm}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-60"
              >
                {saving ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact Auto-Dismissing Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 rounded-lg border px-3 py-2 shadow-lg flex items-center gap-2 text-xs font-medium ${
            toast.tone === "error"
              ? "bg-red-950/95 border-red-500/50 text-red-100"
              : "bg-card border-green-500/40 text-foreground"
          }`}
        >
          <CheckCircle2
            className={`h-3.5 w-3.5 shrink-0 ${
              toast.tone === "error" ? "text-red-400" : "text-green-500"
            }`}
          />
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-60 hover:opacity-100 ml-1"
            aria-label="Close"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
