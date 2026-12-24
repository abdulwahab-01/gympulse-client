import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getGymContext } from "@/lib/gym-auth";
import type {
  AuditLogRecord,
  InvoiceItemRecord,
  InvoiceRecord,
  NotificationRecord,
  PaymentRecord,
} from "@/lib/gym-helpers";
import { InvoicesWorkspace } from "@/components/invoices-workspace";

export default async function InvoicesPage() {
  const ctx = await getGymContext();
  if (!ctx.user) redirect("/auth/login");
  if (!ctx.gym) redirect("/protected");

  const supabase = await createClient();

  const [invRes, payRes, memRes, notifRes, auditRes] = await Promise.all([
    supabase
      .from("invoices")
      .select(
        "id, gym_id, member_id, membership_id, invoice_no, billing_date, subtotal, discount_amount, total_amount, paid_amount, status, notes, voided_at, void_reason, created_at, updated_at, invoice_items(id, invoice_id, item_type, description, amount), members(id, full_name, reg_no, phone, due_amount)"
      )
      .eq("gym_id", ctx.gym.id)
      .order("billing_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("payments")
      .select(
        "id, gym_id, member_id, invoice_id, amount, payment_method, paid_on, payment_type, trainer_shift, status, notes, voided_at, void_reason, created_at"
      )
      .eq("gym_id", ctx.gym.id)
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("members")
      .select("id, full_name, reg_no, phone, expiry_date, due_amount")
      .eq("gym_id", ctx.gym.id)
      .order("full_name", { ascending: true }),
    supabase
      .from("notifications")
      .select(
        "id, member_id, notification_type, channel, recipient_phone, message_body, status, dedupe_key, related_invoice_id, related_payment_id, sent_at"
      )
      .eq("gym_id", ctx.gym.id)
      .eq("notification_type", "payment_confirmation")
      .order("sent_at", { ascending: false })
      .limit(500),
    ctx.isOwner
      ? supabase
          .from("audit_logs")
          .select(
            "id, entity_type, entity_id, action, old_data, new_data, reason, actor_email, created_at"
          )
          .eq("gym_id", ctx.gym.id)
          .eq("entity_type", "invoice")
          .order("created_at", { ascending: false })
          .limit(150)
      : Promise.resolve({ data: [] }),
  ]);

  const initialInvoices: InvoiceRecord[] = (invRes.data || []).map((row) => {
    const r = row as Record<string, unknown>;
    const memRaw = r.members;
    const memObj = Array.isArray(memRaw) ? memRaw[0] || null : memRaw || null;
    return {
      ...(r as unknown as InvoiceRecord),
      subtotal: Number(r.subtotal || 0),
      discount_amount: Number(r.discount_amount || 0),
      total_amount: Number(r.total_amount || 0),
      paid_amount: Number(r.paid_amount || 0),
      invoice_items: ((r.invoice_items as InvoiceItemRecord[]) || []).map(
        (it) => ({
          ...it,
          amount: Number(it.amount || 0),
        })
      ),
      members: memObj as InvoiceRecord["members"],
    };
  });

  return (
    <InvoicesWorkspace
      gym={ctx.gym}
      isOwner={ctx.isOwner}
      todayStr={ctx.todayStr}
      initialInvoices={initialInvoices}
      initialPayments={(payRes.data || []) as PaymentRecord[]}
      members={memRes.data || []}
      initialNotifications={(notifRes.data || []) as NotificationRecord[]}
      initialAuditLogs={(auditRes.data || []) as AuditLogRecord[]}
    />
  );
}
