"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CalendarCheck2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClockAlert,
  FileText,
  Plus,
  Receipt,
  Settings,
  Trash2,
  UserCheck,
  Users,
  UserX,
  Wallet,
  X,
} from "lucide-react";
import {
  formatCurrency,
  pad2,
  PLAN_TYPES,
  type GymRecord,
  type PlanRecord,
} from "@/lib/gym-helpers";

const MONTH_OPTIONS = [
  { value: "01", label: "January" },
  { value: "02", label: "February" },
  { value: "03", label: "March" },
  { value: "04", label: "April" },
  { value: "05", label: "May" },
  { value: "06", label: "June" },
  { value: "07", label: "July" },
  { value: "08", label: "August" },
  { value: "09", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

export interface DashboardMetrics {
  totalMembers: number;
  activeCount: number;
  inactiveCount: number;
  expiringSoonCount: number;
  expiringTodayCount: number;
  expiringTomorrowCount: number;
  expiringIn2DaysCount: number;
  graceCount: number;
  pendingDecisionCount: number;
  keptActiveCount: number;
  todayAttendance: number;
  totalDues: number;
  selectedMonth: string;
  monthLabel: string;
  gymRevenue: number;
  morningPtRevenue: number;
  morningClassRevenue: number;
  eveningPtRevenue: number;
  totalCompletedRevenue: number;
  monthExpenses: number;
  gymNetProfit: number;
  combinedNet: number;
  voidedCount: number;
}

interface DashboardOverviewProps {
  gym: GymRecord;
  isOwner: boolean;
  todayStr: string;
  metrics: DashboardMetrics;
  initialPlans: PlanRecord[];
}

export function DashboardOverview({
  gym,
  isOwner,
  todayStr,
  metrics,
  initialPlans,
}: DashboardOverviewProps) {
  const router = useRouter();
  const [isPendingMonth, startTransition] = useTransition();
  const [gymInfo, setGymInfo] = useState<GymRecord>(gym);
  const [plans, setPlans] = useState<PlanRecord[]>(initialPlans);

  const [editingGym, setEditingGym] = useState(false);
  const [gymForm, setGymForm] = useState({
    name: String(gym.name || ""),
    phone: String(gym.phone || ""),
    address: String(gym.address || ""),
    manager_email: String(gym.manager_email || ""),
    payment_accounts: String(gym.payment_accounts || ""),
  });

  const [showAddPlan, setShowAddPlan] = useState(false);
  const [planForm, setPlanForm] = useState({
    name: "",
    plan_type: "With Cardio",
    duration_days: "30",
    price: "",
  });

  const [saving, setSaving] = useState(false);
  const [togglingBio, setTogglingBio] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(
      () => setToast(null),
      toast.tone === "error" ? 4000 : 2500
    );
    return () => clearTimeout(timer);
  }, [toast]);

  const currentMonthKey = todayStr.slice(0, 7);
  const currentYear = Number(currentMonthKey.slice(0, 4));
  const [selYearStr, selMonthStr] = metrics.selectedMonth.split("-");
  const selYearNum = Number(selYearStr);
  const yearOptions = Array.from(
    new Set([currentYear - 2, currentYear - 1, currentYear, currentYear + 1, selYearNum])
  ).sort((a, b) => a - b);

  const goToMonth = (nextKey: string) => {
    startTransition(() => {
      if (nextKey === currentMonthKey) {
        router.push("/protected", { scroll: false });
      } else {
        router.push(`/protected?month=${nextKey}`, { scroll: false });
      }
    });
  };

  const handleSaveGym = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_gym", ...gymForm }),
      });
      const data = await res.json();
      if (!data.ok) {
        setFormError(data.error || "Could not update gym info.");
        return;
      }
      setGymInfo((prev) => ({
        ...prev,
        name: gymForm.name.trim(),
        phone: gymForm.phone.trim() || null,
        address: gymForm.address.trim() || null,
        manager_email: gymForm.manager_email.trim().toLowerCase() || null,
        payment_accounts: gymForm.payment_accounts.trim() || null,
      }));
      setEditingGym(false);
      setToast({ tone: "success", text: "Saved" });
      router.refresh();
    } catch {
      setFormError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBiometric = async () => {
    setTogglingBio(true);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_biometric" }),
      });
      const data = await res.json();
      if (!data.ok) {
        setToast({
          tone: "error",
          text: data.error || "Could not toggle biometric gate.",
        });
        return;
      }
      setGymInfo((prev) => ({
        ...prev,
        biometric_enabled: Boolean(data.biometric_enabled),
      }));
      setToast({
        tone: "success",
        text: `Biometric ${data.biometric_enabled ? "ON" : "OFF"}`,
      });
    } finally {
      setTogglingBio(false);
    }
  };

  const handleAddPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_plan",
          name: planForm.name,
          plan_type: planForm.plan_type,
          duration_days: Number(planForm.duration_days || 30),
          price: Number(planForm.price || 0),
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setFormError(data.error || "Could not add plan.");
        return;
      }
      if (data.plan) {
        setPlans((prev) => [...prev, data.plan as PlanRecord]);
      }
      setPlanForm({
        name: "",
        plan_type: "With Cardio",
        duration_days: "30",
        price: "",
      });
      setShowAddPlan(false);
      setToast({ tone: "success", text: "Plan added" });
    } catch {
      setFormError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlan = async (plan: PlanRecord) => {
    const ok = window.confirm(
      `Delete plan "${plan.name || "Plan"}"? Existing members on it will keep their records (plan changes to Custom).`
    );
    if (!ok) return;
    setBusyPlanId(plan.id);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_plan", plan_id: plan.id }),
      });
      const data = await res.json();
      if (!data.ok) {
        setToast({
          tone: "error",
          text: data.error || "Could not delete plan.",
        });
        return;
      }
      setPlans((prev) => prev.filter((p) => p.id !== plan.id));
      setToast({ tone: "success", text: "Plan deleted" });
    } finally {
      setBusyPlanId(null);
    }
  };

  const morningTotal = metrics.morningPtRevenue + metrics.morningClassRevenue;
  const totalPtAndClass = morningTotal + metrics.eveningPtRevenue;
  const totalBilled = metrics.gymRevenue + metrics.totalDues;
  const collectionRate =
    totalBilled > 0 ? Math.round((metrics.gymRevenue / totalBilled) * 100) : 100;
  const hasAlerts =
    metrics.pendingDecisionCount > 0 ||
    metrics.graceCount > 0 ||
    metrics.expiringSoonCount > 0;

  const bannerExpiryParts: string[] = [];
  if (metrics.expiringTodayCount > 0) {
    bannerExpiryParts.push(
      metrics.expiringTodayCount === 1
        ? "1 member expires today"
        : `${metrics.expiringTodayCount} members expire today`
    );
  }
  if (metrics.expiringTomorrowCount > 0) {
    bannerExpiryParts.push(
      metrics.expiringTomorrowCount === 1
        ? "1 member expires tomorrow"
        : `${metrics.expiringTomorrowCount} members expire tomorrow`
    );
  }
  if (metrics.expiringIn2DaysCount > 0) {
    bannerExpiryParts.push(
      metrics.expiringIn2DaysCount === 1
        ? "1 member expires in 2 days"
        : `${metrics.expiringIn2DaysCount} members expire in 2 days`
    );
  }

  const cardExpiryParts: string[] = [];
  if (metrics.expiringTodayCount > 0) {
    cardExpiryParts.push(
      metrics.expiringTodayCount === 1
        ? "1 expires today"
        : `${metrics.expiringTodayCount} expire today`
    );
  }
  if (metrics.expiringTomorrowCount > 0) {
    cardExpiryParts.push(
      metrics.expiringTomorrowCount === 1
        ? "1 expires tomorrow"
        : `${metrics.expiringTomorrowCount} expire tomorrow`
    );
  }
  if (metrics.expiringIn2DaysCount > 0) {
    cardExpiryParts.push(
      metrics.expiringIn2DaysCount === 1
        ? "1 expires in 2 days"
        : `${metrics.expiringIn2DaysCount} expire in 2 days`
    );
  }
  const activeCardSubtext =
    cardExpiryParts.length > 0
      ? cardExpiryParts.join(" • ")
      : "None expiring soon";

  const remindButtonLabel =
    metrics.expiringSoonCount === metrics.expiringTodayCount &&
    metrics.expiringTodayCount > 0
      ? metrics.expiringTodayCount === 1
        ? "Remind Member Due Today"
        : `Remind ${metrics.expiringTodayCount} Due Today`
      : "Remind Expiring Members";

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border border-emerald-500/25 bg-card/75 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-500">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            {isOwner ? "Owner Dashboard" : "Manager Dashboard"} • {todayStr}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {gymInfo.name || "Burn Lab Gym"}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {gymInfo.address || "Gym Operations"}
            {gymInfo.phone ? ` • ${gymInfo.phone}` : ""}
            {isOwner && gymInfo.manager_email
              ? ` • Manager: ${gymInfo.manager_email}`
              : ""}
            {isOwner && (
              <span className="ml-2">
                {gymInfo.payment_accounts?.trim() ? (
                  <span className="text-cyan-400">• Payment accounts saved</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setFormError("");
                      setEditingGym(true);
                    }}
                    className="text-amber-400 underline"
                  >
                    • Add online payment accounts
                  </button>
                )}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/protected/attendance"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-500/35 bg-blue-500/15 text-blue-400 hover:bg-blue-500/25"
          >
            <CalendarCheck2 className="h-3.5 w-3.5" />
            Today: {metrics.todayAttendance}/
            {metrics.activeCount +
              metrics.graceCount +
              metrics.pendingDecisionCount +
              metrics.keptActiveCount}
          </Link>

          {isOwner && (
            <>
              <button
                type="button"
                disabled={togglingBio}
                onClick={handleToggleBiometric}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  gymInfo.biometric_enabled
                    ? "bg-blue-500/15 border-blue-500/40 text-blue-400"
                    : "bg-background hover:bg-muted text-muted-foreground"
                }`}
              >
                Biometric: {gymInfo.biometric_enabled ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormError("");
                  setGymForm({
                    name: String(gymInfo.name || ""),
                    phone: String(gymInfo.phone || ""),
                    address: String(gymInfo.address || ""),
                    manager_email: String(gymInfo.manager_email || ""),
                    payment_accounts: String(gymInfo.payment_accounts || ""),
                  });
                  setEditingGym(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border bg-background hover:bg-muted"
              >
                <Settings className="h-3.5 w-3.5" />
                Gym Settings
              </button>
            </>
          )}
        </div>
      </div>

      {/* Follow-Up Alerts Strip (exact counts for today, tomorrow, and 2 days) */}
      {hasAlerts && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm space-y-0.5">
              <div className="font-semibold text-red-700 dark:text-red-400">
                Action Needed on Member Follow-Ups
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-muted-foreground">
                {metrics.pendingDecisionCount > 0 && (
                  <strong className="text-red-600 dark:text-red-400">
                    {metrics.pendingDecisionCount === 1
                      ? "1 pending owner decision"
                      : `${metrics.pendingDecisionCount} pending owner decisions`}
                  </strong>
                )}
                {metrics.graceCount > 0 && (
                  <strong className="text-amber-400">
                    {metrics.graceCount} in 7-day grace period
                  </strong>
                )}
                {bannerExpiryParts.map((part) => (
                  <strong
                    key={part}
                    className="text-red-600 dark:text-red-400"
                  >
                    {part}
                  </strong>
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(metrics.pendingDecisionCount > 0 || metrics.graceCount > 0) && (
              <Link
                href="/protected/members/expired"
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/35 hover:bg-rose-500/30"
              >
                Review Expired & Grace
              </Link>
            )}
            {metrics.expiringSoonCount > 0 && (
              <Link
                href="/protected/members/active"
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-500"
              >
                {remindButtonLabel}
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Member Overview Cards (Active = GREEN, Expiring soon = RED) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Link
          href="/protected/members"
          className="rounded-xl border bg-card/70 p-4 hover:border-emerald-500/50 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>All Members</span>
            <Users className="h-4 w-4" />
          </div>
          <div className="text-2xl font-extrabold">{metrics.totalMembers}</div>
          <div className="text-[11px] text-emerald-500 inline-flex items-center gap-1">
            Open list <ArrowRight className="h-3 w-3" />
          </div>
        </Link>

        <Link
          href="/protected/members/active"
          className="rounded-xl border border-green-500/35 bg-green-500/10 p-4 hover:border-green-500/60 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-green-700 dark:text-green-400">
            <span>Active Members</span>
            <UserCheck className="h-4 w-4" />
          </div>
          <div className="text-2xl font-extrabold text-green-700 dark:text-green-400">
            {metrics.activeCount}
          </div>
          <div
            className={`text-[11px] ${
              metrics.expiringSoonCount > 0
                ? "text-red-600 dark:text-red-400 font-semibold"
                : "text-muted-foreground"
            }`}
          >
            {activeCardSubtext}
          </div>
        </Link>

        <Link
          href="/protected/members/expired"
          className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 hover:border-amber-500/60 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between text-xs text-amber-400">
            <span>Expired & Grace</span>
            <ClockAlert className="h-4 w-4" />
          </div>
          <div className="text-2xl font-extrabold text-amber-400">
            {metrics.graceCount +
              metrics.pendingDecisionCount +
              metrics.keptActiveCount}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {metrics.graceCount} grace • {metrics.pendingDecisionCount} pending
          </div>
        </Link>

        <Link
          href="/protected/members/inactive"
          className="rounded-xl border bg-card/70 p-4 hover:border-zinc-500/50 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Inactive Members</span>
            <UserX className="h-4 w-4" />
          </div>
          <div className="text-2xl font-extrabold">{metrics.inactiveCount}</div>
          <div className="text-[11px] text-muted-foreground">
            Manually deactivated
          </div>
        </Link>
      </div>

      {/* Owner Financial Snapshot with Direct Month Picker */}
      {isOwner && (
        <div className="rounded-xl border bg-card/70 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-base flex items-center gap-2">
                <Wallet className="h-4 w-4 text-emerald-500" />
                Financial Summary — {metrics.monthLabel}
              </h2>
              <p className="text-xs text-muted-foreground">
                Pick any month to check its totals (shows Rs. 0 if empty).
              </p>
            </div>

            {/* Direct Month / Year Picker */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                disabled={isPendingMonth}
                onClick={() => goToMonth(shiftMonthKey(metrics.selectedMonth, -1))}
                className="p-1.5 rounded-lg border bg-background hover:bg-muted disabled:opacity-50"
                title="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <select
                value={selMonthStr}
                disabled={isPendingMonth}
                onChange={(e) => goToMonth(`${selYearStr}-${e.target.value}`)}
                aria-label="Select month"
                className="px-2.5 py-1.5 rounded-lg border bg-background font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>

              <select
                value={selYearStr}
                disabled={isPendingMonth}
                onChange={(e) => goToMonth(`${e.target.value}-${selMonthStr}`)}
                aria-label="Select year"
                className="px-2.5 py-1.5 rounded-lg border bg-background font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={isPendingMonth}
                onClick={() => goToMonth(shiftMonthKey(metrics.selectedMonth, 1))}
                className="p-1.5 rounded-lg border bg-background hover:bg-muted disabled:opacity-50"
                title="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              {metrics.selectedMonth !== currentMonthKey && (
                <button
                  type="button"
                  disabled={isPendingMonth}
                  onClick={() => goToMonth(currentMonthKey)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-500/35 text-emerald-500 font-semibold hover:bg-emerald-500/10"
                >
                  This Month
                </button>
              )}

              {isPendingMonth && (
                <span className="text-muted-foreground ml-1">Loading...</span>
              )}
            </div>
          </div>

          {/* Top Row — Gym Fees Only */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3.5">
              <div className="text-[11px] uppercase font-semibold text-muted-foreground">
                Gym Fees Only
              </div>
              <div className="text-xl font-extrabold text-emerald-500 mt-1">
                {formatCurrency(metrics.gymRevenue)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                {collectionRate}% of billed gym fees
              </div>
            </div>

            <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3.5">
              <div className="text-[11px] uppercase font-semibold text-muted-foreground">
                Pending Dues
              </div>
              <div className="text-xl font-extrabold text-amber-400 mt-1">
                {formatCurrency(metrics.totalDues)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                Across all members
              </div>
            </div>

            <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3.5">
              <div className="text-[11px] uppercase font-semibold text-muted-foreground">
                Expenses
              </div>
              <div className="text-xl font-extrabold text-rose-400 mt-1">
                {formatCurrency(metrics.monthExpenses)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                Gym overhead
              </div>
            </div>

            <div className="rounded-lg border border-teal-500/30 bg-teal-500/5 p-3.5">
              <div className="text-[11px] uppercase font-semibold text-muted-foreground">
                Gym Net Profit
              </div>
              <div
                className={`text-xl font-extrabold mt-1 ${
                  metrics.gymNetProfit >= 0
                    ? "text-green-600 dark:text-green-400"
                    : "text-red-600 dark:text-red-400"
                }`}
              >
                {formatCurrency(metrics.gymNetProfit)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                Gym fees minus expenses
              </div>
            </div>
          </div>

          {/* Bottom Row — Personal Training & Class Only (NO Gym Fees Added) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-3 text-xs">
              <div className="font-semibold text-cyan-400">
                Morning Training
              </div>
              <div className="text-lg font-bold mt-0.5">
                {formatCurrency(morningTotal)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                PT: {formatCurrency(metrics.morningPtRevenue)} • Class:{" "}
                {formatCurrency(metrics.morningClassRevenue)}
              </div>
            </div>

            <div className="rounded-lg border border-indigo-500/25 bg-indigo-500/5 p-3 text-xs">
              <div className="font-semibold text-indigo-400">
                Evening Training
              </div>
              <div className="text-lg font-bold mt-0.5">
                {formatCurrency(metrics.eveningPtRevenue)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Evening PT only (no group class)
              </div>
            </div>

            <div className="rounded-lg border border-zinc-500/30 bg-muted/20 p-3 text-xs">
              <div className="font-semibold text-foreground">
                Personal Training & Class Total
              </div>
              <div className="text-lg font-bold mt-0.5">
                {formatCurrency(totalPtAndClass)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                PT & Class only (gym fees not included)
                {metrics.voidedCount > 0 ? ` • Voided: ${metrics.voidedCount}` : ""}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Link
              href="/protected/reports"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500 hover:underline"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Full Reports & Profit →
            </Link>
          </div>
        </div>
      )}

      {/* Quick Shortcuts + Membership Plans */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border bg-card/70 p-5 space-y-3">
          <h2 className="font-bold text-base">Quick Shortcuts</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Link
              href="/protected/members"
              className="flex items-center gap-2.5 p-3 rounded-lg border bg-background/70 hover:bg-muted text-sm font-medium"
            >
              <Users className="h-4 w-4 text-emerald-500" />
              Manage & Register Members
            </Link>
            <Link
              href="/protected/attendance"
              className="flex items-center gap-2.5 p-3 rounded-lg border bg-background/70 hover:bg-muted text-sm font-medium"
            >
              <CalendarCheck2 className="h-4 w-4 text-blue-500" />
              Attendance Register
            </Link>
            <Link
              href="/protected/invoices"
              className="flex items-center gap-2.5 p-3 rounded-lg border bg-background/70 hover:bg-muted text-sm font-medium"
            >
              <FileText className="h-4 w-4 text-teal-500" />
              Combined Invoices & Receipts
            </Link>
            {isOwner && (
              <Link
                href="/protected/expenses"
                className="flex items-center gap-2.5 p-3 rounded-lg border bg-background/70 hover:bg-muted text-sm font-medium"
              >
                <Receipt className="h-4 w-4 text-rose-400" />
                Log & Track Expenses
              </Link>
            )}
          </div>
        </div>

        {/* Membership Plans (Gym Fee Only) */}
        <div className="rounded-xl border bg-card/70 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base">
                Membership Plans ({plans.length})
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Base gym plans (PT & Morning Class are added on the combined
                invoice).
              </p>
            </div>
            {isOwner && (
              <button
                type="button"
                onClick={() => {
                  setFormError("");
                  setShowAddPlan(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Plan
              </button>
            )}
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {plans.length > 0 ? (
              plans.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg border bg-background/60 text-xs"
                >
                  <div>
                    <div className="font-semibold flex items-center gap-1.5 flex-wrap">
                      <span>{p.name}</span>
                      {p.plan_type && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                          {p.plan_type}
                        </span>
                      )}
                    </div>
                    <div className="text-muted-foreground mt-0.5">
                      {Number(p.duration_days || 30)} days •{" "}
                      {formatCurrency(p.price)}
                    </div>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      disabled={busyPlanId === p.id}
                      onClick={() => handleDeletePlan(p)}
                      className="p-1.5 rounded-md border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                      title="Delete plan"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No plans added yet.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* EDIT GYM SETTINGS MODAL */}
      {editingGym && (
        <Modal
          title="Gym Profile, Manager & Payment Accounts"
          onClose={() => setEditingGym(false)}
        >
          <form onSubmit={handleSaveGym} className="space-y-3">
            {formError && <ErrorBox text={formError} />}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Field label="Gym Name *">
                <input
                  required
                  value={gymForm.name}
                  onChange={(e) =>
                    setGymForm({ ...gymForm, name: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Gym Phone / WhatsApp">
                <input
                  value={gymForm.phone}
                  onChange={(e) =>
                    setGymForm({ ...gymForm, phone: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Field label="Address / City">
                <input
                  value={gymForm.address}
                  onChange={(e) =>
                    setGymForm({ ...gymForm, address: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Manager Login Email (Optional)">
                <input
                  type="email"
                  value={gymForm.manager_email}
                  onChange={(e) =>
                    setGymForm({ ...gymForm, manager_email: e.target.value })
                  }
                  placeholder="manager@gym.com"
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label="Online Payment Accounts (Shown automatically in WhatsApp reminders)">
              <textarea
                rows={5}
                value={gymForm.payment_accounts}
                onChange={(e) =>
                  setGymForm({ ...gymForm, payment_accounts: e.target.value })
                }
                placeholder={`1. Meezan Bank — Title / Account # / IBAN\n2. EasyPaisa — Number\n3. NayaPay — Number`}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingGym(false)}
                className="px-4 py-2 text-xs border rounded-lg hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save Settings"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ADD PLAN MODAL */}
      {showAddPlan && (
        <Modal
          title="Add Membership Plan"
          onClose={() => setShowAddPlan(false)}
        >
          <form onSubmit={handleAddPlan} className="space-y-3">
            {formError && <ErrorBox text={formError} />}
            <Field label="Package Name *">
              <input
                required
                value={planForm.name}
                onChange={(e) =>
                  setPlanForm({ ...planForm, name: e.target.value })
                }
                placeholder="e.g. Standard Monthly"
                className={inputCls}
              />
            </Field>
            <Field label="Gym Fee Option">
              <select
                value={planForm.plan_type}
                onChange={(e) =>
                  setPlanForm({ ...planForm, plan_type: e.target.value })
                }
                className={inputCls}
              >
                {PLAN_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Duration (Days) *">
                <input
                  type="number"
                  min={1}
                  required
                  value={planForm.duration_days}
                  onChange={(e) =>
                    setPlanForm({ ...planForm, duration_days: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Gym Fee (Rs.) *">
                <input
                  type="number"
                  min={0}
                  required
                  value={planForm.price}
                  onChange={(e) =>
                    setPlanForm({ ...planForm, price: e.target.value })
                  }
                  placeholder="3500"
                  className={inputCls}
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddPlan(false)}
                className="px-4 py-2 text-xs border rounded-lg hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {saving ? "Adding..." : "Save Plan"}
              </button>
            </div>
          </form>
        </Modal>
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

const inputCls =
  "w-full p-2 text-xs border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/40";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}

function ErrorBox({ text }: { text: string }) {
  return (
    <div className="p-2.5 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg">
      {text}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border bg-card p-5 shadow-2xl space-y-4 my-auto max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2 border-b pb-3">
          <h2 className="font-bold text-base">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md border hover:bg-muted text-muted-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
