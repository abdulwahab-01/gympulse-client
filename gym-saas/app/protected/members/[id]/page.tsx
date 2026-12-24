import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getGymContext } from "@/lib/gym-auth";
import {
  toDateStr,
  type AuditLogRecord,
  type InvoiceItemRecord,
  type InvoiceRecord,
  type MemberHistoryRecord,
  type MemberRecord,
  type NotificationRecord,
  type PaymentRecord,
} from "@/lib/gym-helpers";
import { MemberHistoryView } from "@/components/member-history-view";

export default async function MemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await getGymContext();
  if (!ctx.user) redirect("/auth/login");
  if (!ctx.gym) redirect("/protected");

  const supabase = await createClient();
  const { data: member } = await supabase
    .from("members")
    .select(
      "id, gym_id, reg_no, plan_id, full_name, father_husband_name, cnic, gender, phone, emergency_contact, address, join_date, registered_at, current_cycle_start, expiry_date, status, trainer_shift, class_enrolled, due_amount, registration_fee, grace_started_at, grace_ends_at, owner_decision_status, owner_decision_at, owner_decision_by, left_at, returned_at, created_at, plans(id, name, plan_type, duration_days, price)"
    )
    .eq("gym_id", ctx.gym.id)
    .eq("id", id)
    .maybeSingle();

  if (!member) {
    return (
      <div className="max-w-md mx-auto mt-12 p-6 border rounded-xl bg-card text-center space-y-3">
        <h1 className="text-lg font-bold">Member Not Found</h1>
        <p className="text-sm text-muted-foreground">
          This member record does not exist in your branch.
        </p>
        <Link
          href="/protected/members"
          className="inline-block px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-zinc-950"
        >
          Back to All Members
        </Link>
      </div>
    );
  }

  const [histRes, mshipRes, invRes, payRes, ciRes, notifRes] = await Promise.all([
    supabase
      .from("member_history")
      .select(
        "id, gym_id, member_id, event_type, title, description, metadata, actor_email, occurred_at"
      )
      .eq("gym_id", ctx.gym.id)
      .eq("member_id", id)
      .order("occurred_at", { ascending: false })
      .limit(300),
    supabase
      .from("memberships")
      .select(
        "id, plan_name, plan_type, start_date, expiry_date, previous_expiry_date, status, owner_decision, owner_decision_at, is_current"
      )
      .eq("gym_id", ctx.gym.id)
      .eq("member_id", id)
      .order("start_date", { ascending: false }),
    supabase
      .from("invoices")
      .select(
        "id, gym_id, member_id, membership_id, invoice_no, billing_date, subtotal, discount_amount, total_amount, paid_amount, status, notes, voided_at, void_reason, created_at, updated_at, invoice_items(id, invoice_id, item_type, description, amount)"
      )
      .eq("gym_id", ctx.gym.id)
      .eq("member_id", id)
      .order("billing_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("payments")
      .select(
        "id, gym_id, member_id, invoice_id, amount, payment_method, paid_on, payment_type, trainer_shift, status, notes, voided_at, void_reason, created_at"
      )
      .eq("gym_id", ctx.gym.id)
      .eq("member_id", id)
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("check_ins")
      .select("checked_in_date, created_at")
      .eq("gym_id", ctx.gym.id)
      .eq("member_id", id)
      .order("checked_in_date", { ascending: false })
      .limit(180),
    supabase
      .from("notifications")
      .select(
        "id, member_id, notification_type, channel, recipient_phone, message_body, status, dedupe_key, related_invoice_id, related_payment_id, sent_at"
      )
      .eq("gym_id", ctx.gym.id)
      .eq("member_id", id)
      .order("sent_at", { ascending: false }),
  ]);

  const invoices: InvoiceRecord[] = (invRes.data || []).map((r) => ({
    ...(r as unknown as InvoiceRecord),
    subtotal: Number(r.subtotal || 0),
    discount_amount: Number(r.discount_amount || 0),
    total_amount: Number(r.total_amount || 0),
    paid_amount: Number(r.paid_amount || 0),
    invoice_items: ((r.invoice_items as InvoiceItemRecord[]) || []).map(
      (it) => ({ ...it, amount: Number(it.amount || 0) })
    ),
  }));

  const seenDates = new Set<string>();
  const initialCheckIns: Array<{ checked_in_date: string; created_at: string | null }> = [];
  for (const row of ciRes.data || []) {
    const dStr = toDateStr(row.checked_in_date, "");
    if (!dStr || seenDates.has(dStr)) continue;
    seenDates.add(dStr);
    initialCheckIns.push({
      checked_in_date: dStr,
      created_at: row.created_at ? String(row.created_at) : null,
    });
  }

  let auditLogs: AuditLogRecord[] = [];
  if (ctx.isOwner) {
    const targetIds = [id, ...invoices.map((i) => i.id)];
    const { data: aRows } = await supabase
      .from("audit_logs")
      .select(
        "id, entity_type, entity_id, action, old_data, new_data, reason, actor_email, created_at"
      )
      .eq("gym_id", ctx.gym.id)
      .in("entity_id", targetIds)
      .order("created_at", { ascending: false })
      .limit(100);
    auditLogs = (aRows || []) as AuditLogRecord[];
  }

  return (
    <MemberHistoryView
      gymId={ctx.gym.id}
      isOwner={ctx.isOwner}
      todayStr={ctx.todayStr}
      member={member as MemberRecord}
      history={(histRes.data || []) as MemberHistoryRecord[]}
      memberships={mshipRes.data || []}
      invoices={invoices}
      payments={(payRes.data || []) as PaymentRecord[]}
      initialCheckIns={initialCheckIns}
      notifications={(notifRes.data || []) as NotificationRecord[]}
      auditLogs={auditLogs}
    />
  );
}
