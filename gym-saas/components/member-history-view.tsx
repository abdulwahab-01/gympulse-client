"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  History,
  MessageCircle,
  ShieldCheck,
  Undo2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  formatCurrency,
  formatDateDMY,
  formatDateTimePKT,
  formatTimePKT,
  getMemberLifecycle,
  getPlanObject,
  lastDayOfMonth,
  pad2,
  toDateStr,
  type AuditLogRecord,
  type InvoiceRecord,
  type MemberHistoryRecord,
  type MemberRecord,
  type NotificationRecord,
  type PaymentRecord,
} from "@/lib/gym-helpers";

interface MembershipCycle {
  id: string;
  plan_name: string | null;
  plan_type: string | null;
  start_date: string;
  expiry_date: string | null;
  previous_expiry_date: string | null;
  status: string;
  owner_decision: string | null;
  owner_decision_at: string | null;
  is_current: boolean;
}

interface CheckInItem {
  checked_in_date: string;
  created_at: string | null;
}

interface MemberHistoryViewProps {
  gymId: string;
  isOwner: boolean;
  todayStr: string;
  member: MemberRecord;
  history: MemberHistoryRecord[];
  memberships: MembershipCycle[];
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
  initialCheckIns: CheckInItem[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
}

type TabKey = "timeline" | "memberships" | "billing" | "attendance" | "comms";

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

function formatDatesInText(text: string): string {
  return text.replace(
    /\b(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g,
    "$3-$2-$1"
  );
}

export function MemberHistoryView({
  gymId,
  isOwner,
  todayStr,
  member,
  history,
  memberships,
  invoices,
  payments,
  initialCheckIns,
  notifications,
  auditLogs,
}: MemberHistoryViewProps) {
  const [tab, setTab] = useState<TabKey>("timeline");
  const [checkIns, setCheckIns] = useState<CheckInItem[]>(initialCheckIns);
  const [calMonth, setCalMonth] = useState(todayStr.slice(0, 7));
  const [calLoading, setCalLoading] = useState(false);

  const life = getMemberLifecycle(member, todayStr);
  const plan = getPlanObject(member.plans);
  const expStr = toDateStr(member.expiry_date, "");
  const totalPaid = useMemo(
    () =>
      payments
        .filter((p) => (p.status || "completed") === "completed")
        .reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments]
  );

  const calSet = useMemo(() => {
    const s = new Set<string>();
    for (const c of checkIns) {
      if (c.checked_in_date.startsWith(calMonth)) s.add(c.checked_in_date);
    }
    return s;
  }, [checkIns, calMonth]);

  const handleMonthSwitch = async (nextMonth: string) => {
    setCalMonth(nextMonth);
    setCalLoading(true);
    try {
      const supabase = createClient();
      const [y, m] = nextMonth.split("-").map(Number);
      const start = `${y}-${pad2(m)}-01`;
      const end = `${y}-${pad2(m)}-${pad2(lastDayOfMonth(y, m))}`;
      const { data } = await supabase
        .from("check_ins")
        .select("checked_in_date, created_at")
        .eq("gym_id", gymId)
        .eq("member_id", member.id)
        .gte("checked_in_date", start)
        .lte("checked_in_date", end)
        .order("checked_in_date", { ascending: false });

      if (data) {
        setCheckIns((prev) => {
          const map = new Map<string, CheckInItem>();
          for (const item of prev) map.set(item.checked_in_date, item);
          for (const r of data) {
            const dStr = toDateStr(r.checked_in_date, "");
            if (dStr) {
              map.set(dStr, {
                checked_in_date: dStr,
                created_at: r.created_at ? String(r.created_at) : null,
              });
            }
          }
          return Array.from(map.values()).sort((a, b) =>
            b.checked_in_date.localeCompare(a.checked_in_date)
          );
        });
      }
    } finally {
      setCalLoading(false);
    }
  };

  const handleUndoCheckIn = async (dateKey: string) => {
    const res = await fetch("/api/gym", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "undo_check_in",
        member_id: member.id,
        check_in_date: dateKey,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      setCheckIns((prev) => prev.filter((c) => c.checked_in_date !== dateKey));
    }
  };

  const [cy, cm] = calMonth.split("-").map(Number);
  const daysInCal = lastDayOfMonth(cy, cm);
  const firstWeekday = new Date(Date.UTC(cy, cm - 1, 1)).getUTCDay();
  const calLabel = new Date(Date.UTC(cy, cm - 1, 1)).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  const tabs: Array<{
    id: TabKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "timeline", label: `Timeline (${history.length})`, icon: History },
    {
      id: "memberships",
      label: `Plans & Renewals (${memberships.length})`,
      icon: Clock,
    },
    {
      id: "billing",
      label: `Invoices & Payments (${invoices.length})`,
      icon: FileText,
    },
    {
      id: "attendance",
      label: `Attendance (${checkIns.length})`,
      icon: CalendarCheck2,
    },
    {
      id: "comms",
      label: isOwner
        ? `WhatsApp & Audit (${notifications.length + auditLogs.length})`
        : `WhatsApp Log (${notifications.length})`,
      icon: MessageCircle,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Back + Header */}
      <div className="space-y-3">
        <Link
          href="/protected/members"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All Members
        </Link>

        <div className="rounded-xl border bg-card/75 p-5 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {member.reg_no && (
                <span className="font-mono text-sm font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  #{member.reg_no}
                </span>
              )}
              <h1 className="text-2xl font-bold">{member.full_name}</h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${life.badgeClass}`}
              >
                {life.badgeLabel}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {member.phone || "No phone"}
              {member.cnic ? ` • CNIC: ${member.cnic}` : ""}
              {member.address ? ` • ${member.address}` : ""}
            </p>
            {member.left_at && (
              <p className="text-[11px] text-rose-400">
                Marked left / inactive: {formatDateTimePKT(member.left_at)}
              </p>
            )}
            {member.returned_at && (
              <p className="text-[11px] text-emerald-500">
                Last returned / reactivated:{" "}
                {formatDateTimePKT(member.returned_at)}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs w-full lg:w-auto">
            <div className="p-2.5 rounded-lg border bg-background/70">
              <div className="text-muted-foreground">Joined</div>
              <div className="font-mono font-semibold mt-0.5">
                {member.join_date ? formatDateDMY(member.join_date, "—") : "—"}
              </div>
            </div>
            <div className="p-2.5 rounded-lg border bg-background/70">
              <div className="text-muted-foreground">Expiry</div>
              <div className="font-mono font-semibold mt-0.5">
                {expStr ? formatDateDMY(expStr, "—") : "—"}
              </div>
            </div>
            <div className="p-2.5 rounded-lg border bg-background/70">
              <div className="text-muted-foreground">Reg Fee</div>
              <div className="font-semibold mt-0.5">
                {Number(member.registration_fee || 0) > 0
                  ? formatCurrency(member.registration_fee)
                  : "Nil"}
              </div>
            </div>
            <div className="p-2.5 rounded-lg border bg-background/70">
              <div className="text-muted-foreground">Total Paid</div>
              <div className="font-semibold text-emerald-500 mt-0.5">
                {formatCurrency(totalPaid)}
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-muted-foreground px-1">
          Current Plan:{" "}
          <strong className="text-foreground">{plan?.name || "Custom"}</strong>
          {plan?.plan_type && plan.plan_type !== plan.name
            ? ` (${plan.plan_type})`
            : ""}{" "}
          • Pending Due:{" "}
          <strong
            className={
              Number(member.due_amount || 0) > 0
                ? "text-amber-400"
                : "text-emerald-500"
            }
          >
            {formatCurrency(member.due_amount || 0)}
          </strong>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                active
                  ? "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold"
                  : "bg-card hover:bg-muted text-muted-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CHRONOLOGICAL TIMELINE */}
      {tab === "timeline" && (
        <div className="rounded-xl border bg-card/70 divide-y">
          {history.length > 0 ? (
            history.map((ev) => (
              <div key={ev.id} className="p-4 flex flex-wrap justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-semibold text-sm">{ev.title}</div>
                  {ev.description && (
                    <div className="text-xs text-muted-foreground">
                      {formatDatesInText(ev.description)}
                    </div>
                  )}
                </div>
                <div className="text-right text-[11px] text-muted-foreground">
                  <div>{formatDateTimePKT(ev.occurred_at)}</div>
                  {ev.actor_email && <div>by {ev.actor_email}</div>}
                </div>
              </div>
            ))
          ) : (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No recorded history entries yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MEMBERSHIP CYCLES */}
      {tab === "memberships" && (
        <div className="rounded-xl border bg-card/70 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b bg-muted/30 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="p-3">Plan</th>
                  <th className="p-3">Start</th>
                  <th className="p-3">Expiry</th>
                  <th className="p-3">Prev Expiry</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Owner Decision</th>
                </tr>
              </thead>
              <tbody>
                {memberships.length > 0 ? (
                  memberships.map((mc) => (
                    <tr key={mc.id} className="border-b">
                      <td className="p-3 text-xs">
                        <div className="font-semibold">
                          {mc.plan_name || "Custom Plan"}
                        </div>
                        {mc.plan_type && mc.plan_type !== mc.plan_name && (
                          <div className="text-muted-foreground">{mc.plan_type}</div>
                        )}
                      </td>
                      <td className="p-3 font-mono text-xs">
                        {formatDateDMY(mc.start_date, "—")}
                      </td>
                      <td className="p-3 font-mono text-xs">
                        {formatDateDMY(mc.expiry_date, "—")}
                      </td>
                      <td className="p-3 font-mono text-xs text-muted-foreground">
                        {formatDateDMY(mc.previous_expiry_date, "—")}
                      </td>
                      <td className="p-3 text-xs capitalize">
                        {mc.status.replace(/_/g, " ")}
                        {mc.is_current && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-semibold">
                            Current
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {mc.owner_decision
                          ? `${mc.owner_decision.replace(/_/g, " ")} (${formatDateTimePKT(
                              mc.owner_decision_at
                            )})`
                          : "—"}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={6}
                      className="p-8 text-center text-muted-foreground text-xs"
                    >
                      No membership cycles stored yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: INVOICES & PAYMENTS */}
      {tab === "billing" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border bg-card/70 overflow-hidden">
            <div className="p-3.5 border-b font-semibold text-sm flex justify-between">
              <span>Combined Invoices ({invoices.length})</span>
              <Link
                href="/protected/invoices"
                className="text-xs text-emerald-500 hover:underline font-medium"
              >
                Open Invoices →
              </Link>
            </div>
            <div className="divide-y max-h-96 overflow-y-auto">
              {invoices.length > 0 ? (
                invoices.map((inv) => (
                  <div key={inv.id} className="p-3.5 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="font-mono font-bold text-emerald-500">
                        {inv.invoice_no}
                      </span>
                      <span className="uppercase font-semibold">
                        {inv.status}
                      </span>
                    </div>
                    <div className="text-muted-foreground">
                      {formatDateDMY(inv.billing_date, "—")} • Total:{" "}
                      <strong className="text-foreground">
                        {formatCurrency(inv.total_amount)}
                      </strong>{" "}
                      • Paid: {formatCurrency(inv.paid_amount)}
                    </div>
                    <div className="space-y-0.5 text-[11px] text-muted-foreground">
                      {(inv.invoice_items || []).map((it, idx) => (
                        <div key={it.id || idx} className="flex justify-between">
                          <span>{it.description}</span>
                          <span>{formatCurrency(it.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No invoices yet.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border bg-card/70 overflow-hidden">
            <div className="p-3.5 border-b font-semibold text-sm">
              Payment Transactions ({payments.length})
            </div>
            <div className="divide-y max-h-96 overflow-y-auto">
              {payments.length > 0 ? (
                payments.map((p) => {
                  const isVoid = (p.status || "completed") !== "completed";
                  return (
                    <div
                      key={p.id}
                      className={`p-3.5 text-xs space-y-1 ${isVoid ? "opacity-65" : ""}`}
                    >
                      <div className="flex justify-between">
                        <span className="font-mono">
                          {formatDateDMY(p.paid_on, "—")}
                        </span>
                        <span
                          className={`font-bold ${
                            isVoid ? "line-through text-rose-400" : "text-emerald-500"
                          }`}
                        >
                          {formatCurrency(p.amount)}
                        </span>
                      </div>
                      <div className="text-muted-foreground capitalize">
                        Method: {p.payment_method || "cash"} • Status:{" "}
                        {p.status || "completed"}
                      </div>
                      {p.notes && (
                        <div className="text-[11px] text-muted-foreground">
                          {p.notes}
                        </div>
                      )}
                      {p.void_reason && (
                        <div className="text-[11px] text-rose-400">
                          Reversal: {p.void_reason}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No payments recorded yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ATTENDANCE */}
      {tab === "attendance" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border bg-card/70 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">{calLabel}</div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleMonthSwitch(shiftMonth(calMonth, -1))}
                  className="p-1.5 rounded border hover:bg-muted"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMonthSwitch(shiftMonth(calMonth, 1))}
                  className="p-1.5 rounded border hover:bg-muted"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="text-xs text-muted-foreground">
              {calLoading ? "Loading..." : `${calSet.size} / ${daysInCal} days present`}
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
            <div className="grid grid-cols-7 gap-1 text-xs">
              {Array.from({ length: firstWeekday }).map((_, i) => (
                <div key={`pad-${i}`} />
              ))}
              {Array.from({ length: daysInCal }).map((_, idx) => {
                const dayNum = idx + 1;
                const dStr = `${cy}-${pad2(cm)}-${pad2(dayNum)}`;
                const hit = calSet.has(dStr);
                return (
                  <div
                    key={dStr}
                    className={`py-2 rounded text-center font-mono ${
                      hit
                        ? "bg-emerald-500/25 text-emerald-400 font-bold border border-emerald-500/40"
                        : "bg-muted/40 text-muted-foreground"
                    }`}
                  >
                    {dayNum}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border bg-card/70 overflow-hidden">
            <div className="p-3.5 border-b font-semibold text-sm">
              Check-In Log ({checkIns.length})
            </div>
            <div className="max-h-80 overflow-y-auto divide-y">
              {checkIns.length > 0 ? (
                checkIns.map((ci) => (
                  <div
                    key={ci.checked_in_date}
                    className="p-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-emerald-400">
                        {formatDateDMY(ci.checked_in_date)}
                      </span>
                      {ci.created_at && (
                        <span className="text-muted-foreground ml-2">
                          {formatTimePKT(ci.created_at)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUndoCheckIn(ci.checked_in_date)}
                      className="inline-flex items-center gap-1 text-rose-400 hover:underline text-[11px]"
                    >
                      <Undo2 className="h-3 w-3" />
                      Undo
                    </button>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No attendance entries yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: WHATSAPP LOG + OWNER AUDIT LOGS */}
      {tab === "comms" && (
        <div className="space-y-4">
          <div className="rounded-xl border bg-card/70 overflow-hidden">
            <div className="p-3.5 border-b font-semibold text-sm">
              WhatsApp Notifications ({notifications.length})
            </div>
            <div className="divide-y max-h-72 overflow-y-auto">
              {notifications.length > 0 ? (
                notifications.map((n) => (
                  <div key={n.id} className="p-3.5 text-xs space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold uppercase text-emerald-500">
                        {n.notification_type.replace(/_/g, " ")}
                      </span>
                      <span className="text-muted-foreground">
                        {n.status === "sent" ? "Sent ✓" : "Opened"} •{" "}
                        {formatDateTimePKT(n.sent_at)}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground whitespace-pre-wrap line-clamp-3">
                      {n.message_body}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No WhatsApp messages logged for this member yet.
                </div>
              )}
            </div>
          </div>

          {isOwner && (
            <div className="rounded-xl border bg-card/70 overflow-hidden">
              <div className="p-3.5 border-b font-semibold text-sm flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                Audit Logs (Owner Only — {auditLogs.length})
              </div>
              <div className="divide-y max-h-72 overflow-y-auto">
                {auditLogs.length > 0 ? (
                  auditLogs.map((a) => (
                    <div key={a.id} className="p-3.5 text-xs space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold uppercase text-blue-400">
                          {a.entity_type}: {a.action.replace(/_/g, " ")}
                        </span>
                        <span className="text-muted-foreground">
                          {formatDateTimePKT(a.created_at)} •{" "}
                          {a.actor_email || "owner"}
                        </span>
                      </div>
                      {a.reason && (
                        <div className="text-muted-foreground">
                          Reason: {a.reason}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    No edits or owner decisions recorded yet.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
