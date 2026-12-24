"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  formatCurrency,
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
  const [searchQuery, setSearchQuery] = useState("");

  const [showAdd, setShowAdd] = useState(false);
  const [deleting, setDeleting] = useState<ExpenseRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const [form, setForm] = useState({
    title: "",
    category: "Utilities",
    amount: "",
    expense_date: todayStr,
  });

  const filtered = useMemo(() => {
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

  const totalAmount = useMemo(
    () => filtered.reduce((s, e) => s + Number(e.amount || 0), 0),
    [filtered]
  );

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
      setForm({ title: "", category: "Utilities", amount: "", expense_date: todayStr });
      setToast({ tone: "success", text: "Expense recorded." });
    } catch {
      setFormError("Network error. Please try again.");
    } finally {
      setSaving(false);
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
        body: JSON.stringify({ action: "delete_expense", expense_id: deleting.id }),
      });
      const data = await res.json();
      if (!data.ok) {
        setFormError(data.error || "Could not delete expense.");
        return;
      }
      setExpenses((prev) => prev.filter((x) => x.id !== deleting.id));
      setDeleting(null);
      setToast({ tone: "success", text: "Expense removed." });
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ["Date", "Title", "Category", "Amount (Rs)"];
    const rows = filtered.map((e) =>
      [
        toDateStr(e.expense_date),
        e.title || "",
        e.category || "Other",
        Number(e.amount || 0),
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
      allTime ? "all" : monthFilter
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
            Track gym overhead separately from member invoices (Owner only).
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
            Total Shown
          </div>
          <div className="text-2xl font-extrabold text-rose-400 mt-1">
            {formatCurrency(totalAmount)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {filtered.length} entries ({allTime ? "All Time" : monthFilter})
          </div>
        </div>
        <div className="sm:col-span-2 rounded-xl border bg-card/70 p-4 space-y-2">
          <div className="text-[11px] uppercase font-semibold text-muted-foreground">
            By Category
          </div>
          {byCategory.length > 0 ? (
            <div className="flex flex-wrap gap-2 text-xs">
              {byCategory.map(([cat, amt]) => (
                <span
                  key={cat}
                  className="px-2.5 py-1 rounded-lg border bg-background/70"
                >
                  {cat}: <strong>{formatCurrency(amt)}</strong>
                </span>
              ))}
            </div>
          ) : (
            <div className="text-xs text-muted-foreground">
              No expenses in this period.
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border bg-card/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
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
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length > 0 ? (
                filtered.map((exp) => (
                  <tr key={exp.id} className="border-b hover:bg-muted/20">
                    <td className="p-3 font-mono text-xs">
                      {toDateStr(exp.expense_date)}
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
                    <td className="p-3 text-right">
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
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={5}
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
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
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
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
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
                  onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                  className="w-full p-2 text-xs border rounded-lg bg-background"
                />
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
              {toDateStr(deleting.expense_date)}? Profit reports will update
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

      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border p-3.5 shadow-2xl flex items-start gap-2.5 text-xs ${
            toast.tone === "error"
              ? "bg-rose-950/95 border-rose-500/50 text-rose-200"
              : "bg-card border-emerald-500/40 text-foreground"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
          <span className="flex-1">{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
