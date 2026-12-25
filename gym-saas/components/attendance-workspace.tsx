"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  Search,
  Undo2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  formatDateDMY,
  formatTimePKT,
  getMemberLifecycle,
  lastDayOfMonth,
  pad2,
  toDateStr,
  type MemberRecord,
} from "@/lib/gym-helpers";

interface AttendanceWorkspaceProps {
  gymId: string;
  gymName: string;
  todayStr: string;
  initialMembers: MemberRecord[];
  initialDayMap: Record<string, string>;
  initialMonthDates: Record<string, string[]>;
  initialLastVisit: Record<string, string>;
}

interface CheckInRow {
  checked_in_date: string;
  created_at: string | null;
}

interface ToastState {
  tone: "success" | "warning" | "error";
  text: string;
}

function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().split("T")[0];
}

function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function escapeCsv(val: string | number): string {
  const s = String(val ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

export function AttendanceWorkspace({
  gymId,
  gymName,
  todayStr,
  initialMembers,
  initialDayMap,
  initialMonthDates,
  initialLastVisit,
}: AttendanceWorkspaceProps) {
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [loadedMonth, setLoadedMonth] = useState(todayStr.slice(0, 7));
  const [dayMap, setDayMap] = useState<Record<string, string>>(initialDayMap);
  const [monthDates, setMonthDates] =
    useState<Record<string, string[]>>(initialMonthDates);
  const [lastVisit, setLastVisit] =
    useState<Record<string, string>>(initialLastVisit);

  const [filter, setFilter] = useState<"all" | "present" | "absent">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [quickRegNo, setQuickRegNo] = useState("");
  const [loadingDate, setLoadingDate] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [historyMember, setHistoryMember] = useState<MemberRecord | null>(null);
  const [historyRows, setHistoryRows] = useState<CheckInRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (!historyMember) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHistoryMember(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [historyMember]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(
      () => setToast(null),
      toast.tone === "error" ? 4000 : 2500
    );
    return () => clearTimeout(t);
  }, [toast]);

  const sortedPool = useMemo(() => {
    const pool = initialMembers.filter((m) => {
      const life = getMemberLifecycle(m, selectedDate);
      return !life.isInactive || Boolean(dayMap[m.id]);
    });
    return [...pool].sort((a, b) => {
      const ra = Number(a.reg_no || 0);
      const rb = Number(b.reg_no || 0);
      if (ra > 0 && rb > 0) return ra - rb;
      if (ra > 0) return -1;
      if (rb > 0) return 1;
      return (a.full_name || "").localeCompare(b.full_name || "");
    });
  }, [initialMembers, selectedDate, dayMap]);

  const stats = useMemo(() => {
    const total = sortedPool.length;
    const present = sortedPool.filter((m) => Boolean(dayMap[m.id])).length;
    const absent = Math.max(0, total - present);
    const rate = total > 0 ? Math.round((present / total) * 100) : 0;
    return { total, present, absent, rate };
  }, [sortedPool, dayMap]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rq = q.startsWith("#") ? q.slice(1) : q;
    return sortedPool.filter((m) => {
      const isPresent = Boolean(dayMap[m.id]);
      if (filter === "present" && !isPresent) return false;
      if (filter === "absent" && isPresent) return false;
      if (!q) return true;
      const regStr = m.reg_no ? String(m.reg_no) : "";
      return (
        (m.full_name || "").toLowerCase().includes(q) ||
        (m.phone || "").toLowerCase().includes(q) ||
        (m.cnic || "").toLowerCase().includes(q) ||
        (regStr && (regStr === rq || regStr.includes(rq)))
      );
    });
  }, [sortedPool, dayMap, filter, searchQuery]);

  const switchDate = async (nextDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    setSelectedDate(nextDate);
    setLoadingDate(true);
    try {
      const supabase = createClient();
      const { data: dayRows, error: dayErr } = await supabase
        .from("check_ins")
        .select("member_id, created_at")
        .eq("gym_id", gymId)
        .eq("checked_in_date", nextDate);

      if (dayErr) {
        setToast({ tone: "error", text: dayErr.message });
        return;
      }

      const nextDayMap: Record<string, string> = {};
      for (const r of dayRows || []) {
        if (r.member_id && !nextDayMap[r.member_id]) {
          nextDayMap[r.member_id] = r.created_at ? String(r.created_at) : "marked";
        }
      }
      setDayMap(nextDayMap);

      const nextMonth = nextDate.slice(0, 7);
      if (nextMonth !== loadedMonth) {
        const [my, mm] = nextMonth.split("-").map(Number);
        const startStr = `${my}-${pad2(mm)}-01`;
        const endStr = `${my}-${pad2(mm)}-${pad2(lastDayOfMonth(my, mm))}`;
        const grouped: Record<string, Set<string>> = {};
        const lastMap: Record<string, string> = {};
        const pageSize = 1000;

        for (let page = 0; page < 10; page++) {
          const fromIdx = page * pageSize;
          const { data: mRows, error: mErr } = await supabase
            .from("check_ins")
            .select("member_id, checked_in_date")
            .eq("gym_id", gymId)
            .gte("checked_in_date", startStr)
            .lte("checked_in_date", endStr)
            .order("checked_in_date", { ascending: false })
            .range(fromIdx, fromIdx + pageSize - 1);
          if (mErr || !mRows || mRows.length === 0) break;
          for (const row of mRows) {
            if (!row.member_id) continue;
            const dStr = toDateStr(row.checked_in_date, "");
            if (!dStr) continue;
            if (!grouped[row.member_id]) grouped[row.member_id] = new Set();
            grouped[row.member_id].add(dStr);
            if (!lastMap[row.member_id] || dStr > lastMap[row.member_id]) {
              lastMap[row.member_id] = dStr;
            }
          }
          if (mRows.length < pageSize) break;
        }

        const nextMonthDates: Record<string, string[]> = {};
        for (const [mid, set] of Object.entries(grouped)) {
          nextMonthDates[mid] = Array.from(set);
        }
        setMonthDates(nextMonthDates);
        setLastVisit(lastMap);
        setLoadedMonth(nextMonth);
      }
    } finally {
      setLoadingDate(false);
    }
  };

  const applyCheckInLocally = (
    memberId: string,
    dateKey: string,
    createdAt: string
  ) => {
    if (dateKey === selectedDate) {
      setDayMap((prev) => ({ ...prev, [memberId]: createdAt }));
    }
    if (dateKey.slice(0, 7) === loadedMonth) {
      setMonthDates((prev) => {
        const cur = prev[memberId] || [];
        if (cur.includes(dateKey)) return prev;
        return { ...prev, [memberId]: [...cur, dateKey] };
      });
      setLastVisit((prev) => {
        const cur = prev[memberId] || "";
        if (cur >= dateKey) return prev;
        return { ...prev, [memberId]: dateKey };
      });
    }
  };

  const removeCheckInLocally = (memberId: string, dateKey: string) => {
    if (dateKey === selectedDate) {
      setDayMap((prev) => {
        const next = { ...prev };
        delete next[memberId];
        return next;
      });
    }
    if (dateKey.slice(0, 7) === loadedMonth) {
      setMonthDates((prev) => {
        const filtered = (prev[memberId] || []).filter((d) => d !== dateKey);
        const next = { ...prev, [memberId]: filtered };
        setLastVisit((lvPrev) => {
          const sorted = [...filtered].sort();
          const lvNext = { ...lvPrev };
          if (sorted.length > 0) lvNext[memberId] = sorted[sorted.length - 1];
          else delete lvNext[memberId];
          return lvNext;
        });
        return next;
      });
    }
    setHistoryRows((prev) =>
      prev.filter((r) => r.checked_in_date !== dateKey)
    );
  };

  const handleMarkPresent = async (m: MemberRecord) => {
    setBusyId(m.id);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check_in",
          member_id: m.id,
          check_in_date: selectedDate,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setToast({ tone: "error", text: data.error || "Could not mark Present." });
        return;
      }
      applyCheckInLocally(
        m.id,
        selectedDate,
        String(data.created_at || new Date().toISOString())
      );
      setToast({
        tone: data.warning ? "warning" : "success",
        text: data.message || `${m.full_name} marked Present.`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleUndo = async (memberId: string, fullName: string, dateKey: string) => {
    setBusyId(memberId);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "undo_check_in",
          member_id: memberId,
          check_in_date: dateKey,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setToast({ tone: "error", text: data.error || "Could not undo attendance." });
        return;
      }
      removeCheckInLocally(memberId, dateKey);
      setToast({
        tone: "success",
        text: `Removed attendance for ${fullName} on ${formatDateDMY(dateKey)}.`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickRegSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickRegNo.trim()) return;
    setQuickBusy(true);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check_in_by_reg",
          reg_no: quickRegNo.trim(),
          check_in_date: selectedDate,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setToast({ tone: "error", text: data.error || "Member not found." });
        return;
      }
      if (data.member_id) {
        applyCheckInLocally(
          String(data.member_id),
          selectedDate,
          String(data.created_at || new Date().toISOString())
        );
      }
      setQuickRegNo("");
      setToast({
        tone: data.warning ? "warning" : "success",
        text: data.message || "Marked Present.",
      });
    } finally {
      setQuickBusy(false);
    }
  };

  const openHistoryModal = async (m: MemberRecord) => {
    setHistoryMember(m);
    setHistoryRows([]);
    setHistoryLoading(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from("check_ins")
        .select("checked_in_date, created_at")
        .eq("gym_id", gymId)
        .eq("member_id", m.id)
        .order("checked_in_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(120);

      const seen = new Set<string>();
      const unique: CheckInRow[] = [];
      for (const row of data || []) {
        const dStr = toDateStr(row.checked_in_date, "");
        if (!dStr || seen.has(dStr)) continue;
        seen.add(dStr);
        unique.push({
          checked_in_date: dStr,
          created_at: row.created_at ? String(row.created_at) : null,
        });
      }
      setHistoryRows(unique);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleExportCsv = () => {
    const mName = monthLabel(loadedMonth);
    const displaySelected = formatDateDMY(selectedDate);
    const headers = [
      "Reg #",
      "Member Name",
      "Phone",
      `Status on ${displaySelected}`,
      "Check-In Time",
      `Days Present (${mName})`,
      `Last Visit (${mName})`,
    ];
    const rows = sortedPool.map((m) => {
      const timeVal = dayMap[m.id];
      const visited = Boolean(timeVal);
      const count = (monthDates[m.id] || []).length;
      return [
        m.reg_no ? `#${m.reg_no}` : "",
        m.full_name || "",
        m.phone || "",
        visited ? "Present" : "Absent",
        visited && timeVal !== "marked" ? formatTimePKT(timeVal) : visited ? "Marked" : "",
        count,
        lastVisit[m.id] ? formatDateDMY(lastVisit[m.id]) : "",
      ]
        .map(escapeCsv)
        .join(",");
    });
    const csv = [headers.map(escapeCsv).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${gymName.replace(/\s+/g, "-").toLowerCase()}-attendance-${displaySelected}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const [selY, selM] = selectedDate.split("-").map(Number);
  const daysInSelMonth = lastDayOfMonth(selY, selM);
  const firstWeekday = new Date(Date.UTC(selY, selM - 1, 1)).getUTCDay();
  const activeMonthLabel = monthLabel(loadedMonth);
  const displaySelectedDate = formatDateDMY(selectedDate);
  const modalMonthSet = useMemo(() => {
    if (!historyMember) return new Set<string>();
    return new Set(monthDates[historyMember.id] || []);
  }, [historyMember, monthDates]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <CalendarCheck2 className="h-6 w-6 text-blue-500" />
            Attendance Register
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Track daily presence, quick check-in by Reg #, and inspect monthly history without reloading.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border bg-card hover:bg-muted transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV ({displaySelectedDate})
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border bg-card/70 p-3.5">
          <div className="text-[11px] uppercase font-semibold text-muted-foreground">
            Total Active
          </div>
          <div className="text-2xl font-bold mt-1">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
          <div className="text-[11px] uppercase font-semibold text-emerald-500">
            Present
          </div>
          <div className="text-2xl font-bold mt-1 text-emerald-500">
            {stats.present}
          </div>
        </div>
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5">
          <div className="text-[11px] uppercase font-semibold text-rose-400">
            Absent
          </div>
          <div className="text-2xl font-bold mt-1 text-rose-400">
            {stats.absent}
          </div>
        </div>
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-3.5">
          <div className="text-[11px] uppercase font-semibold text-blue-400">
            Attendance Rate
          </div>
          <div className="text-2xl font-bold mt-1 text-blue-400">
            {stats.rate}%
          </div>
        </div>
      </div>

      {/* Date Switcher + Quick Reg # Check-In */}
      <div className="rounded-xl border bg-card/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => switchDate(shiftDate(selectedDate, -1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border rounded-lg bg-background hover:bg-muted"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => switchDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            <button
              type="button"
              onClick={() => switchDate(shiftDate(selectedDate, 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border rounded-lg bg-background hover:bg-muted"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            {selectedDate !== todayStr && (
              <button
                type="button"
                onClick={() => switchDate(todayStr)}
                className="px-2.5 py-1.5 text-xs font-semibold border border-blue-500/35 text-blue-400 rounded-lg hover:bg-blue-500/10"
              >
                Today
              </button>
            )}
            {loadingDate && (
              <span className="text-xs text-muted-foreground ml-1">
                Loading...
              </span>
            )}
          </div>

          <form
            onSubmit={handleQuickRegSubmit}
            className="flex items-center gap-1.5"
          >
            <input
              type="number"
              min={1}
              step={1}
              value={quickRegNo}
              onChange={(e) => setQuickRegNo(e.target.value)}
              placeholder="Quick Reg # (e.g. 42)"
              className="w-44 px-3 py-1.5 text-xs font-mono border border-emerald-500/40 rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <button
              type="submit"
              disabled={quickBusy}
              className="px-3.5 py-1.5 text-xs font-bold rounded-lg bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {quickBusy ? "Marking..." : "✓ Mark Present"}
            </button>
          </form>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { id: "all" as const, label: `All (${stats.total})` },
              { id: "present" as const, label: `Present (${stats.present})` },
              { id: "absent" as const, label: `Absent (${stats.absent})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === tab.id
                    ? tab.id === "present"
                      ? "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold"
                      : tab.id === "absent"
                      ? "bg-rose-500 text-white border-rose-500 font-semibold"
                      : "bg-blue-500 text-white border-blue-500 font-semibold"
                    : "bg-background hover:bg-muted text-muted-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Reg #, name, phone..."
              className="w-full pl-9 pr-8 py-1.5 text-xs border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-blue-500/40"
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
      </div>

      {/* Attendance Table */}
      <div className="rounded-xl border bg-card/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b bg-muted/30 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3">Reg #</th>
                <th className="p-3">Member</th>
                <th className="p-3">Status ({displaySelectedDate})</th>
                <th className="p-3">Time</th>
                <th className="p-3">{activeMonthLabel}</th>
                <th className="p-3">Last Visit</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.length > 0 ? (
                visibleRows.map((m) => {
                  const life = getMemberLifecycle(m, selectedDate);
                  const checkedAt = dayMap[m.id];
                  const isPresent = Boolean(checkedAt);
                  const monthCount = (monthDates[m.id] || []).length;
                  const last = lastVisit[m.id] || "";
                  return (
                    <tr
                      key={m.id}
                      className={`border-b transition-colors ${
                        isPresent
                          ? "bg-emerald-500/5 hover:bg-emerald-500/10"
                          : "hover:bg-muted/20"
                      }`}
                    >
                      <td className="p-3 font-mono text-xs font-bold text-blue-400">
                        {m.reg_no ? `#${m.reg_no}` : "—"}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold flex items-center gap-1.5 flex-wrap">
                          <span>{m.full_name}</span>
                          {life.isExpired && !life.isInactive && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                              {life.inGracePeriod
                                ? `Grace ${life.daysOverdue}/7d`
                                : `${life.daysOverdue}d overdue`}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {m.phone || "No phone"}
                        </div>
                      </td>
                      <td className="p-3">
                        {isPresent ? (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            ✓ Present
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground border">
                            Absent
                          </span>
                        )}
                      </td>
                      <td className="p-3 font-mono text-xs text-muted-foreground">
                        {isPresent
                          ? checkedAt !== "marked"
                            ? formatTimePKT(checkedAt)
                            : "Marked"
                          : "—"}
                      </td>
                      <td className="p-3 text-xs">
                        <strong>{monthCount}</strong>{" "}
                        <span className="text-muted-foreground">
                          {monthCount === 1 ? "day" : "days"}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-xs text-muted-foreground">
                        {last ? formatDateDMY(last) : "—"}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {isPresent ? (
                            <button
                              type="button"
                              disabled={busyId === m.id}
                              onClick={() =>
                                handleUndo(
                                  m.id,
                                  m.full_name || "Member",
                                  selectedDate
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                            >
                              <Undo2 className="h-3 w-3" />
                              Undo
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === m.id}
                              onClick={() => handleMarkPresent(m)}
                              className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/35 hover:bg-emerald-500/30 disabled:opacity-50"
                            >
                              {busyId === m.id ? "..." : "Mark Present"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openHistoryModal(m)}
                            className="inline-flex items-center gap-1 text-xs text-blue-400 hover:underline font-medium"
                          >
                            <History className="h-3 w-3" />
                            Calendar
                          </button>
                          <Link
                            href={`/protected/members/${m.id}`}
                            className="text-xs text-muted-foreground hover:text-foreground underline"
                          >
                            Profile
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="p-10 text-center text-sm text-muted-foreground"
                  >
                    No matching members for this date or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Member Attendance Calendar Modal */}
      {historyMember && (
        <div
          onClick={() => setHistoryMember(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-xl border bg-card p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b pb-3">
              <div>
                <h2 className="font-bold text-base">
                  Attendance History —{" "}
                  {historyMember.reg_no ? `#${historyMember.reg_no} ` : ""}
                  {historyMember.full_name}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {activeMonthLabel}:{" "}
                  <strong className="text-emerald-500">
                    {modalMonthSet.size} / {daysInSelMonth} days present
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryMember(null)}
                className="p-1.5 rounded-md border hover:bg-muted text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3 rounded-lg border bg-background/60 space-y-2">
                <div className="text-[11px] uppercase font-semibold text-muted-foreground">
                  {activeMonthLabel}
                </div>
                <div className="grid grid-cols-7 gap-1 text-[10px] text-center text-muted-foreground font-semibold">
                  <span>Su</span>
                  <span>Mo</span>
                  <span>Tu</span>
                  <span>We</span>
                  <span>Th</span>
                  <span>Fr</span>
                  <span>Sa</span>
                </div>
                <div className="grid grid-cols-7 gap-1 text-[11px]">
                  {Array.from({ length: firstWeekday }).map((_, i) => (
                    <div key={`p-${i}`} />
                  ))}
                  {Array.from({ length: daysInSelMonth }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const key = `${selY}-${pad2(selM)}-${pad2(dayNum)}`;
                    const present = modalMonthSet.has(key);
                    return (
                      <div
                        key={key}
                        className={`py-1.5 rounded text-center font-mono ${
                          present
                            ? "bg-emerald-500/25 text-emerald-400 font-bold border border-emerald-500/40"
                            : "bg-muted/40 text-muted-foreground"
                        } ${key === selectedDate ? "ring-2 ring-blue-400" : ""}`}
                      >
                        {dayNum}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-lg border bg-background/60 space-y-2">
                <div className="text-[11px] uppercase font-semibold text-muted-foreground">
                  Recent Check-Ins (latest 120)
                </div>
                {historyLoading ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    Loading check-ins...
                  </p>
                ) : historyRows.length > 0 ? (
                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                    {historyRows.map((row) => (
                      <div
                        key={row.checked_in_date}
                        className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded border bg-muted/30"
                      >
                        <div>
                          <span className="font-mono font-semibold text-emerald-400">
                            {formatDateDMY(row.checked_in_date)}
                          </span>
                          {row.created_at && (
                            <span className="text-[11px] text-muted-foreground ml-2">
                              {formatTimePKT(row.created_at)}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleUndo(
                              historyMember.id,
                              historyMember.full_name || "Member",
                              row.checked_in_date
                            )
                          }
                          className="text-[11px] text-rose-400 hover:underline"
                        >
                          Undo
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    No attendance recorded yet.
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-between items-center pt-1">
              <Link
                href={`/protected/members/${historyMember.id}`}
                className="text-xs text-blue-400 hover:underline font-medium"
              >
                Open Full Member History →
              </Link>
              <button
                type="button"
                onClick={() => setHistoryMember(null)}
                className="px-4 py-1.5 text-xs border rounded-lg hover:bg-muted"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact Auto-Dismissing Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 max-w-xs rounded-lg border px-3 py-2 shadow-lg flex items-start gap-2 text-xs font-medium ${
            toast.tone === "error"
              ? "bg-red-950/95 border-red-500/50 text-red-100"
              : toast.tone === "warning"
              ? "bg-amber-950/95 border-amber-500/50 text-amber-200"
              : "bg-card border-green-500/40 text-foreground"
          }`}
        >
          {toast.tone === "success" ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-60 hover:opacity-100 mt-0.5"
            aria-label="Close"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
