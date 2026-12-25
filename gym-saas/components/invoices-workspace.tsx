"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  FileText,
  MessageCircle,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { WhatsAppAction } from "@/components/whatsapp-action";
import {
  buildNotificationDedupeKey,
  buildPaymentConfirmationMessage,
  buildWaUrl,
  formatCurrency,
  formatDateTimePKT,
  ITEM_TYPE_LABELS,
  PAYMENT_METHODS,
  toDateStr,
  type AuditLogRecord,
  type GymRecord,
  type InvoiceItemRecord,
  type InvoiceItemType,
  type InvoiceRecord,
  type NotificationRecord,
  type PaymentRecord,
} from "@/lib/gym-helpers";

interface LightMember {
  id: string;
  full_name: string | null;
  reg_no: number | null;
  phone: string | null;
  expiry_date: string | null;
  due_amount: number | null;
}

interface InvoicesWorkspaceProps {
  gym: GymRecord;
  isOwner: boolean;
  todayStr: string;
  initialInvoices: InvoiceRecord[];
  initialPayments: PaymentRecord[];
  members: LightMember[];
  initialNotifications: NotificationRecord[];
  initialAuditLogs: AuditLogRecord[];
}

interface EditableItem {
  item_type: InvoiceItemType;
  description: string;
  amount: string;
}

interface ToastState {
  tone: "success" | "error";
  text: string;
  wa?: {
    memberId: string;
    phone: string;
    dedupeKey: string;
    message: string;
    invoiceId: string;
    paymentId?: string | null;
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const DEFAULT_CREATE_ITEMS: EditableItem[] = [
  { item_type: "registration", description: "Registration Fee", amount: "" },
  { item_type: "gym", description: "Gym Membership Fee", amount: "" },
  { item_type: "class_morning", description: "Morning Class Fee", amount: "" },
  { item_type: "pt_morning", description: "Personal Training Fee", amount: "" },
];

export function InvoicesWorkspace({
  gym,
  isOwner,
  todayStr,
  initialInvoices,
  initialPayments,
  members,
  initialNotifications,
  initialAuditLogs,
}: InvoicesWorkspaceProps) {
  const router = useRouter();
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(initialInvoices);
  const [payments, setPayments] = useState<PaymentRecord[]>(initialPayments);
  const [notifications, setNotifications] =
    useState<NotificationRecord[]>(initialNotifications);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>(initialAuditLogs);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "paid" | "partial" | "unpaid" | "void"
  >("all");
  const [monthFilter, setMonthFilter] = useState(todayStr.slice(0, 7));
  const [allTime, setAllTime] = useState(false);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<InvoiceRecord | null>(null);
  const [paying, setPaying] = useState<InvoiceRecord | null>(null);
  const [deleting, setDeleting] = useState<InvoiceRecord | null>(null);
  const [viewing, setViewing] = useState<InvoiceRecord | null>(null);
  const [copiedImg, setCopiedImg] = useState(false);
  const [showAudit, setShowAudit] = useState(false);

  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState<ToastState | null>(null);

  // Create Combined Invoice Form
  const [createForm, setCreateForm] = useState({
    member_id: members[0]?.id || "",
    billing_date: todayStr,
    discount_amount: "0",
    paid_amount: "",
    payment_method: "cash",
    notes: "",
    idempotency_key: "",
  });
  const [createItems, setCreateItems] =
    useState<EditableItem[]>(DEFAULT_CREATE_ITEMS);

  // Edit Invoice Form (Owner Only)
  const [editItems, setEditItems] = useState<EditableItem[]>([]);
  const [editForm, setEditForm] = useState({
    discount_amount: "0",
    new_paid_amount: "",
    notes: "",
    reason: "",
  });

  // Add Payment Form
  const [payForm, setPayForm] = useState({
    amount: "",
    paid_on: todayStr,
    payment_method: "cash",
    notes: "",
    idempotency_key: "",
  });

  // Delete Reason Form (Owner Only)
  const [deleteReason, setDeleteReason] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCreating(false);
        setEditing(null);
        setPaying(null);
        setDeleting(null);
        setViewing(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(
      () => setToast(null),
      toast.wa ? 6000 : toast.tone === "error" ? 4000 : 2500
    );
    return () => clearTimeout(t);
  }, [toast]);

  const gymName = String(gym.name || "Burn Lab Gym");

  const notifByKey = useMemo(() => {
    const map = new Map<string, NotificationRecord>();
    for (const n of notifications) map.set(n.dedupe_key, n);
    return map;
  }, [notifications]);

  const membersById = useMemo(() => {
    const map = new Map<string, LightMember>();
    for (const m of members) map.set(m.id, m);
    return map;
  }, [members]);

  const paymentsByInvoice = useMemo(() => {
    const map = new Map<string, PaymentRecord[]>();
    for (const p of payments) {
      if (!p.invoice_id) continue;
      const list = map.get(p.invoice_id) || [];
      list.push(p);
      map.set(p.invoice_id, list);
    }
    return map;
  }, [payments]);

  const refreshData = async () => {
    setRefreshing(true);
    try {
      const supabase = createClient();
      const [invRes, itemsRes, payRes, auditRes] = await Promise.all([
        supabase
          .from("invoices")
          .select(
            "id, gym_id, member_id, membership_id, invoice_no, billing_date, subtotal, discount_amount, total_amount, paid_amount, status, notes, voided_at, void_reason, created_at, updated_at"
          )
          .eq("gym_id", gym.id)
          .order("billing_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("invoice_items")
          .select("id, invoice_id, item_type, description, amount")
          .eq("gym_id", gym.id)
          .limit(2000),
        supabase
          .from("payments")
          .select(
            "id, gym_id, member_id, invoice_id, amount, payment_method, paid_on, payment_type, trainer_shift, status, notes, voided_at, void_reason, created_at"
          )
          .eq("gym_id", gym.id)
          .order("paid_on", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(1000),
        isOwner
          ? supabase
              .from("audit_logs")
              .select(
                "id, entity_type, entity_id, action, old_data, new_data, reason, actor_email, created_at"
              )
              .eq("gym_id", gym.id)
              .eq("entity_type", "invoice")
              .order("created_at", { ascending: false })
              .limit(150)
          : Promise.resolve({ data: [] }),
      ]);

      if (invRes.data) {
        const itemsByInvoice = new Map<string, InvoiceItemRecord[]>();
        for (const row of itemsRes.data || []) {
          if (!row.invoice_id) continue;
          const list = itemsByInvoice.get(row.invoice_id) || [];
          list.push({
            id: row.id,
            invoice_id: row.invoice_id,
            item_type: row.item_type as InvoiceItemType,
            description: row.description,
            amount: Number(row.amount || 0),
          });
          itemsByInvoice.set(row.invoice_id, list);
        }

        const merged: InvoiceRecord[] = invRes.data.map((row) => {
          const mem = row.member_id ? membersById.get(row.member_id) : undefined;
          return {
            id: row.id,
            gym_id: row.gym_id,
            member_id: row.member_id,
            membership_id: row.membership_id,
            invoice_no: row.invoice_no,
            billing_date: row.billing_date,
            subtotal: Number(row.subtotal || 0),
            discount_amount: Number(row.discount_amount || 0),
            total_amount: Number(row.total_amount || 0),
            paid_amount: Number(row.paid_amount || 0),
            status: row.status as InvoiceRecord["status"],
            notes: row.notes,
            voided_at: row.voided_at,
            void_reason: row.void_reason,
            created_at: row.created_at,
            updated_at: row.updated_at,
            invoice_items: itemsByInvoice.get(row.id) || [],
            members: mem
              ? {
                  id: mem.id,
                  full_name: mem.full_name,
                  reg_no: mem.reg_no,
                  phone: mem.phone,
                  due_amount: mem.due_amount,
                }
              : null,
          };
        });
        setInvoices(merged);
      }

      if (payRes.data) setPayments(payRes.data as PaymentRecord[]);
      if (isOwner && auditRes.data) {
        setAuditLogs(auditRes.data as AuditLogRecord[]);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rq = q.startsWith("#") ? q.slice(1) : q;
    return invoices.filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      if (!allTime && monthFilter) {
        const bDate = toDateStr(inv.billing_date, "");
        if (!bDate.startsWith(monthFilter)) return false;
      }
      if (!q) return true;
      const mem = inv.members;
      const regStr = mem?.reg_no ? String(mem.reg_no) : "";
      const itemText = (inv.invoice_items || [])
        .map((it) => it.description)
        .join(" ")
        .toLowerCase();
      return (
        inv.invoice_no.toLowerCase().includes(q) ||
        (mem?.full_name || "").toLowerCase().includes(q) ||
        (mem?.phone || "").toLowerCase().includes(q) ||
        (inv.notes || "").toLowerCase().includes(q) ||
        itemText.includes(q) ||
        (regStr && (regStr === rq || regStr.includes(rq)))
      );
    });
  }, [invoices, statusFilter, allTime, monthFilter, searchQuery]);

  const summary = useMemo(() => {
    const completedRevenue = payments
      .filter((p) => {
        if ((p.status || "completed") !== "completed") return false;
        if (allTime || !monthFilter) return true;
        return toDateStr(p.paid_on, "").startsWith(monthFilter);
      })
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    let pendingBalance = 0;
    let voidedCount = 0;
    for (const inv of filteredInvoices) {
      if (inv.status === "void") {
        voidedCount++;
        continue;
      }
      pendingBalance += Math.max(0, inv.total_amount - inv.paid_amount);
    }

    return {
      count: filteredInvoices.length,
      completedRevenue,
      pendingBalance,
      voidedCount,
    };
  }, [payments, filteredInvoices, allTime, monthFilter]);

  const calcDraftTotals = (items: EditableItem[], discountText: string) => {
    const subtotal = items.reduce((s, it) => {
      const n = Number(String(it.amount).replace(/,/g, "").trim());
      return s + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
    const discount = Math.max(0, Number(discountText || 0));
    return { subtotal, discount, total: Math.max(0, subtotal - discount) };
  };

  const createTotals = calcDraftTotals(createItems, createForm.discount_amount);
  const editTotals = calcDraftTotals(editItems, editForm.discount_amount);

  const openCreateModal = () => {
    setFormError("");
    setCreateItems(DEFAULT_CREATE_ITEMS.map((x) => ({ ...x })));
    setCreateForm({
      member_id: members[0]?.id || "",
      billing_date: todayStr,
      discount_amount: "0",
      paid_amount: "",
      payment_method: "cash",
      notes: "",
      idempotency_key: crypto.randomUUID(),
    });
    setCreating(true);
  };

  const openEditModal = (inv: InvoiceRecord) => {
    setFormError("");
    const items = (inv.invoice_items || []).map((it) => ({
      item_type: it.item_type,
      description: it.description,
      amount: String(Number(it.amount || 0)),
    }));
    setEditItems(
      items.length > 0
        ? items
        : [
            {
              item_type: "gym",
              description: "Gym Membership Fee",
              amount: String(inv.subtotal),
            },
          ]
    );
    setEditForm({
      discount_amount: String(Number(inv.discount_amount || 0)),
      new_paid_amount: "",
      notes: inv.notes || "",
      reason: "",
    });
    setEditing(inv);
  };

  const openPayModal = (inv: InvoiceRecord) => {
    setFormError("");
    const remaining = Math.max(0, inv.total_amount - inv.paid_amount);
    setPayForm({
      amount: String(remaining),
      paid_on: todayStr,
      payment_method: "cash",
      notes: "",
      idempotency_key: crypto.randomUUID(),
    });
    setPaying(inv);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const cleanItems = createItems
      .map((it) => ({
        item_type: it.item_type,
        description: it.description.trim() || ITEM_TYPE_LABELS[it.item_type],
        amount: Number(String(it.amount).replace(/,/g, "").trim() || 0),
      }))
      .filter((it) => Number.isFinite(it.amount) && it.amount > 0);

    if (!createForm.member_id) {
      setFormError("Please select a member.");
      return;
    }
    if (cleanItems.length === 0) {
      setFormError("Enter at least one fee amount greater than 0.");
      return;
    }
    if (createTotals.discount > createTotals.subtotal) {
      setFormError("Discount cannot exceed subtotal.");
      return;
    }

    const paidNum =
      createForm.paid_amount.trim() === ""
        ? createTotals.total
        : Math.max(0, Number(createForm.paid_amount));
    if (!Number.isFinite(paidNum) || paidNum > createTotals.total) {
      setFormError("Amount paid cannot exceed grand total.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_invoice",
          member_id: createForm.member_id,
          billing_date: createForm.billing_date,
          items: cleanItems,
          discount_amount: createTotals.discount,
          paid_amount: paidNum,
          payment_method: createForm.payment_method,
          notes: createForm.notes,
          idempotency_key: createForm.idempotency_key,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setFormError(data.error || "Could not create invoice.");
        return;
      }
      await refreshData();
      setCreating(false);
      router.refresh();

      const mem = membersById.get(createForm.member_id);
      const invNo = String(data.invoice?.invoice_no || "");
      setToast({
        tone: "success",
        text: `Saved — ${invNo}`,
        wa:
          paidNum > 0 && mem?.phone
            ? {
                memberId: mem.id,
                phone: mem.phone,
                dedupeKey: buildNotificationDedupeKey(
                  mem.id,
                  "payment_confirmation",
                  String(data.invoice?.payment_id || invNo)
                ),
                message: buildPaymentConfirmationMessage({
                  gymName,
                  memberName: mem.full_name || "Member",
                  invoiceNo: invNo,
                  paidAmount: paidNum,
                  totalAmount: createTotals.total,
                  dueAmount: Math.max(0, createTotals.total - paidNum),
                  expiryDate: toDateStr(mem.expiry_date, ""),
                  items: cleanItems,
                }),
                invoiceId: String(data.invoice?.invoice_id || ""),
                paymentId: data.invoice?.payment_id || null,
              }
            : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFormError("");
    const cleanItems = editItems
      .map((it) => ({
        item_type: it.item_type,
        description: it.description.trim() || ITEM_TYPE_LABELS[it.item_type],
        amount: Number(String(it.amount).replace(/,/g, "").trim() || 0),
      }))
      .filter((it) => Number.isFinite(it.amount) && it.amount >= 0);

    if (cleanItems.length === 0) {
      setFormError("Keep at least one line item.");
      return;
    }
    if (editTotals.discount > editTotals.subtotal) {
      setFormError("Discount cannot exceed subtotal.");
      return;
    }

    const effectivePaid =
      editForm.new_paid_amount.trim() === ""
        ? editing.paid_amount
        : Math.max(0, Number(editForm.new_paid_amount));
    if (effectivePaid > editTotals.total) {
      setFormError(
        `Paid amount (${formatCurrency(effectivePaid)}) is higher than the new total (${formatCurrency(editTotals.total)}). Enter a corrected Paid Amount below.`
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_invoice",
          invoice_id: editing.id,
          items: cleanItems,
          discount_amount: editTotals.discount,
          notes: editForm.notes,
          new_paid_amount:
            editForm.new_paid_amount.trim() === "" ? null : effectivePaid,
          reason: editForm.reason.trim() || "Invoice correction",
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setFormError(data.error || "Could not update invoice.");
        return;
      }
      await refreshData();
      setEditing(null);
      router.refresh();
      setToast({
        tone: "success",
        text: `Saved — ${editing.invoice_no}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paying) return;
    setFormError("");
    const amt = Number(payForm.amount || 0);
    const remaining = Math.max(0, paying.total_amount - paying.paid_amount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > remaining) {
      setFormError(`Enter an amount between 1 and ${remaining}.`);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_invoice_payment",
          invoice_id: paying.id,
          amount: amt,
          paid_on: payForm.paid_on,
          payment_method: payForm.payment_method,
          notes: payForm.notes,
          idempotency_key: payForm.idempotency_key,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setFormError(data.error || "Could not record payment.");
        return;
      }
      await refreshData();
      router.refresh();
      const mem = paying.member_id ? membersById.get(paying.member_id) : undefined;
      const newPaidTotal = Number(
        data.result?.paid_amount || paying.paid_amount + amt
      );
      setPaying(null);
      setToast({
        tone: "success",
        text: `Saved — ${formatCurrency(amt)}`,
        wa:
          paying.members?.phone && paying.member_id
            ? {
                memberId: paying.member_id,
                phone: paying.members.phone,
                dedupeKey: buildNotificationDedupeKey(
                  paying.member_id,
                  "payment_confirmation",
                  String(data.result?.payment_id || `${paying.id}:${newPaidTotal}`)
                ),
                message: buildPaymentConfirmationMessage({
                  gymName,
                  memberName: paying.members.full_name || "Member",
                  invoiceNo: paying.invoice_no,
                  paidAmount: amt,
                  totalAmount: paying.total_amount,
                  dueAmount: Math.max(0, paying.total_amount - newPaidTotal),
                  expiryDate: mem ? toDateStr(mem.expiry_date, "") : "",
                  items: paying.invoice_items || [],
                }),
                invoiceId: paying.id,
                paymentId: data.result?.payment_id || null,
              }
            : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSubmit = async () => {
    if (!deleting) return;
    setFormError("");
    setSaving(true);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete_invoice",
          invoice_id: deleting.id,
          reason: deleteReason.trim() || "Deleted by owner",
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setFormError(data.error || "Could not delete invoice.");
        return;
      }
      const deletedId = deleting.id;
      const deletedNo = deleting.invoice_no;
      setInvoices((prev) => prev.filter((inv) => inv.id !== deletedId));
      setPayments((prev) => prev.filter((p) => p.invoice_id !== deletedId));
      setDeleting(null);
      setDeleteReason("");
      await refreshData();
      router.refresh();
      setToast({
        tone: "success",
        text: `Deleted ${deletedNo}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleOpenWhatsAppFromReceipt = async (inv: InvoiceRecord) => {
    const phone = inv.members?.phone;
    if (!phone) {
      setToast({
        tone: "error",
        text: "No phone number saved for this member.",
      });
      return;
    }

    const memProfile = inv.member_id ? membersById.get(inv.member_id) : undefined;
    const dueBal =
      inv.status === "void" ? 0 : Math.max(0, inv.total_amount - inv.paid_amount);
    const invPayments = paymentsByInvoice.get(inv.id) || [];
    const latestCompletedPay = invPayments.find(
      (p) => (p.status || "completed") === "completed"
    );

    const message =
      inv.paid_amount > 0 && inv.status !== "void"
        ? buildPaymentConfirmationMessage({
            gymName,
            memberName: inv.members?.full_name || "Member",
            invoiceNo: inv.invoice_no,
            paidAmount: inv.paid_amount,
            totalAmount: inv.total_amount,
            dueAmount: dueBal,
            expiryDate: memProfile ? toDateStr(memProfile.expiry_date, "") : "",
            items: inv.invoice_items || [],
          })
        : [
            `Assalam-o-Alaikum ${inv.members?.full_name || "Member"},`,
            `Here is your invoice summary from *${gymName}*:`,
            ``,
            `Receipt #: ${inv.invoice_no}`,
            `Date: ${toDateStr(inv.billing_date)}`,
            ...(inv.invoice_items || []).map(
              (it) =>
                `- ${it.description}: Rs. ${Number(it.amount).toLocaleString("en-US")}`
            ),
            `Grand Total: Rs. ${inv.total_amount.toLocaleString("en-US")}`,
            ...(dueBal > 0
              ? [`Pending Balance: Rs. ${dueBal.toLocaleString("en-US")}`]
              : []),
            ``,
            `Thank you!`,
            `*${gymName}*`,
          ].join("\n");

    const waUrl = buildWaUrl(phone, message);
    if (!waUrl) {
      setToast({
        tone: "error",
        text: "Member phone number looks invalid for WhatsApp.",
      });
      return;
    }

    // Open synchronously so browsers don't block the tab
    window.open(waUrl, "_blank", "noopener,noreferrer");

    // Log silently if not already recorded
    if (inv.member_id && inv.paid_amount > 0 && inv.status !== "void") {
      const dedupeKey = buildNotificationDedupeKey(
        inv.member_id,
        "payment_confirmation",
        String(latestCompletedPay?.id || inv.invoice_no)
      );
      if (!notifByKey.has(dedupeKey)) {
        try {
          const res = await fetch("/api/gym", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "log_notification",
              member_id: inv.member_id,
              notification_type: "payment_confirmation",
              dedupe_key: dedupeKey,
              recipient_phone: phone,
              message_body: message,
              related_invoice_id: inv.id,
              related_payment_id: latestCompletedPay?.id || null,
            }),
          });
          const data = await res.json();
          if (data.ok && data.notification) {
            setNotifications((prev) => [
              data.notification,
              ...prev.filter((x) => x.id !== data.notification.id),
            ]);
          }
        } catch {
          // WhatsApp tab is already open; skip background log failure
        }
      }
    }
  };

  const handlePrintReceipt = (inv: InvoiceRecord) => {
    const win = window.open("", "_blank", "width=420,height=740");
    if (!win) return;
    const logoUrl = `${window.location.origin}/logo.png`;
    const items = inv.invoice_items || [];
    const dueBal =
      inv.status === "void" ? 0 : Math.max(0, inv.total_amount - inv.paid_amount);

    const itemRowsHtml = items
      .map(
        (it) =>
          `<div class="row"><span>${escapeHtml(it.description)}</span><span>Rs. ${Number(
            it.amount
          ).toLocaleString("en-US")}</span></div>`
      )
      .join("");

    win.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>Receipt ${escapeHtml(inv.invoice_no)}</title>
  <style>
    body { font-family: 'Courier New', Courier, monospace; padding: 20px; max-width: 320px; margin: 0 auto; color: #000; }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .logo { max-height: 58px; max-width: 140px; object-fit: contain; margin: 0 auto 8px; display: block; }
    .line { border-top: 1px dashed #000; margin: 10px 0; }
    .row { display: flex; justify-content: space-between; gap: 10px; margin: 5px 0; font-size: 12px; }
    .row span:last-child { text-align: right; white-space: nowrap; }
    .total { font-size: 15px; font-weight: bold; margin-top: 6px; }
    .policy { font-size: 10px; line-height: 1.4; }
    .policy ol { margin: 4px 0 0; padding-left: 16px; }
    .void-stamp { border: 2px solid #b91c1c; color: #b91c1c; padding: 4px; text-align: center; font-weight: bold; margin: 8px 0; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="center">
    <img src="${logoUrl}" class="logo" onerror="this.style.display='none'" />
    <div class="bold" style="font-size:17px;">${escapeHtml(gymName)}</div>
    ${gym.address ? `<div style="font-size:11px;">${escapeHtml(String(gym.address))}</div>` : ""}
    ${gym.phone ? `<div style="font-size:11px;">Tel: ${escapeHtml(String(gym.phone))}</div>` : ""}
  </div>
  ${inv.status === "void" ? `<div class="void-stamp">VOIDED RECEIPT</div>` : ""}
  <div class="line"></div>
  <div class="row"><span>Invoice #:</span><span class="bold">${escapeHtml(inv.invoice_no)}</span></div>
  <div class="row"><span>Date:</span><span>${escapeHtml(toDateStr(inv.billing_date))}</span></div>
  ${inv.members?.reg_no ? `<div class="row"><span>Reg #:</span><span class="bold">#${inv.members.reg_no}</span></div>` : ""}
  <div class="row"><span>Member:</span><span class="bold">${escapeHtml(inv.members?.full_name || "Member")}</span></div>
  <div class="row"><span>Status:</span><span class="bold">${escapeHtml(inv.status.toUpperCase())}</span></div>
  <div class="line"></div>
  ${itemRowsHtml}
  <div class="line"></div>
  ${inv.discount_amount > 0 ? `<div class="row"><span>Subtotal:</span><span>Rs. ${inv.subtotal.toLocaleString("en-US")}</span></div><div class="row"><span>Discount:</span><span>-Rs. ${inv.discount_amount.toLocaleString("en-US")}</span></div>` : ""}
  <div class="row total"><span>GRAND TOTAL:</span><span>Rs. ${inv.total_amount.toLocaleString("en-US")}</span></div>
  <div class="row"><span>Amount Paid:</span><span class="bold">Rs. ${inv.paid_amount.toLocaleString("en-US")}</span></div>
  <div class="row"><span>Balance Due:</span><span>Rs. ${dueBal.toLocaleString("en-US")}</span></div>
  <div class="line"></div>
  <div class="policy">
    <div class="center bold">IMPORTANT MEMBERSHIP POLICY</div>
    <ol>
      <li>All Membership Fees Are Strictly Non-Refundable.</li>
      <li>Memberships Are Non-Transferable and Cannot Be Transferred to Any Other Person.</li>
      <li>No Membership Adjustments, Extensions, or Fee Adjustments Will Be Allowed.</li>
    </ol>
  </div>
  <div class="line"></div>
  <div class="center" style="font-size:10px;">Official Combined Receipt • ${escapeHtml(gymName)}</div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  const handleCopyReceiptPng = async (inv: InvoiceRecord) => {
    try {
      const items = inv.invoice_items || [];
      const rowH = 22;
      const itemsH = Math.max(1, items.length) * rowH;
      const discountExtra = inv.discount_amount > 0 ? 22 : 0;
      const width = 400;
      const height = 560 + itemsH + discountExtra;
      const scale = 2;

      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(scale, scale);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = inv.status === "void" ? "#dc2626" : "#ff6200";
      ctx.fillRect(0, 0, width, 10);

      let y = 32;
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          const ratio = Math.min(130 / img.width, 50 / img.height);
          const w = img.width * ratio;
          const h = img.height * ratio;
          ctx.drawImage(img, (width - w) / 2, 18, w, h);
          y = 84;
          resolve();
        };
        img.onerror = () => resolve();
        img.src = "/logo.png";
      });

      ctx.textAlign = "center";
      ctx.fillStyle = "#09090b";
      ctx.font = "bold 19px sans-serif";
      ctx.fillText(gymName, width / 2, y);
      y += 18;
      ctx.fillStyle = "#52525b";
      ctx.font = "11px sans-serif";
      if (gym.address) {
        ctx.fillText(String(gym.address).slice(0, 52), width / 2, y);
        y += 15;
      }
      if (gym.phone) {
        ctx.fillText(`Tel: ${gym.phone}`, width / 2, y);
        y += 16;
      }

      const drawDash = (lineY: number) => {
        ctx.strokeStyle = "#d4d4d8";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(24, lineY);
        ctx.lineTo(width - 24, lineY);
        ctx.stroke();
        ctx.setLineDash([]);
      };

      const drawPair = (label: string, val: string, py: number, bold = false) => {
        ctx.textAlign = "left";
        ctx.fillStyle = "#52525b";
        ctx.font = bold ? "bold 12px sans-serif" : "12px sans-serif";
        ctx.fillText(label.slice(0, 34), 26, py);
        ctx.textAlign = "right";
        ctx.fillStyle = "#09090b";
        ctx.font = bold ? "bold 12px sans-serif" : "12px sans-serif";
        ctx.fillText(val, width - 26, py);
      };

      drawDash(y);
      y += 22;
      drawPair("Invoice #", inv.invoice_no, y, true);
      y += 20;
      drawPair("Date", toDateStr(inv.billing_date), y);
      y += 20;
      if (inv.members?.reg_no) {
        drawPair("Reg #", `#${inv.members.reg_no}`, y, true);
        y += 20;
      }
      drawPair("Member", inv.members?.full_name || "Member", y, true);
      y += 20;
      drawPair("Status", inv.status.toUpperCase(), y, true);
      y += 14;
      drawDash(y);
      y += 22;

      items.forEach((it) => {
        drawPair(
          it.description,
          `Rs. ${Number(it.amount).toLocaleString("en-US")}`,
          y
        );
        y += rowH;
      });

      if (inv.discount_amount > 0) {
        drawPair(
          "Discount",
          `-Rs. ${inv.discount_amount.toLocaleString("en-US")}`,
          y
        );
        y += 22;
      }

      y += 6;
      ctx.fillStyle = inv.status === "void" ? "#fef2f2" : "#fff7ed";
      ctx.fillRect(24, y - 16, width - 48, 48);
      ctx.textAlign = "left";
      ctx.fillStyle = inv.status === "void" ? "#991b1b" : "#9a3412";
      ctx.font = "bold 13px sans-serif";
      ctx.fillText(
        inv.status === "void" ? "VOIDED TOTAL" : "GRAND TOTAL",
        36,
        y + 13
      );
      ctx.textAlign = "right";
      ctx.fillStyle = inv.status === "void" ? "#dc2626" : "#ea580c";
      ctx.font = "bold 18px sans-serif";
      ctx.fillText(
        `Rs. ${inv.total_amount.toLocaleString("en-US")}`,
        width - 36,
        y + 14
      );
      y += 52;

      drawPair("Amount Paid", `Rs. ${inv.paid_amount.toLocaleString("en-US")}`, y, true);
      y += 20;
      const dueBal =
        inv.status === "void" ? 0 : Math.max(0, inv.total_amount - inv.paid_amount);
      drawPair(
        "Balance Due",
        dueBal > 0 ? `Rs. ${dueBal.toLocaleString("en-US")}` : "Rs. 0 (Paid)",
        y,
        true
      );
      y += 24;

      ctx.fillStyle = "#f4f4f5";
      ctx.fillRect(24, y, width - 48, 128);
      ctx.strokeStyle = "#e4e4e7";
      ctx.strokeRect(24, y, width - 48, 128);
      ctx.textAlign = "center";
      ctx.fillStyle = "#18181b";
      ctx.font = "bold 10.5px sans-serif";
      ctx.fillText("IMPORTANT MEMBERSHIP POLICY", width / 2, y + 20);
      ctx.textAlign = "left";
      ctx.fillStyle = "#3f3f46";
      ctx.font = "10px sans-serif";
      ctx.fillText("1. All Membership Fees Are Strictly Non-Refundable.", 34, y + 44);
      ctx.fillText("2. Memberships Are Non-Transferable and Cannot Be", 34, y + 64);
      ctx.fillText("   Transferred to Any Other Person.", 34, y + 78);
      ctx.fillText("3. No Membership Adjustments, Extensions, or Fee", 34, y + 98);
      ctx.fillText("   Adjustments Will Be Allowed.", 34, y + 112);

      canvas.toBlob(async (blob) => {
        if (!blob) return;
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blob }),
          ]);
          setCopiedImg(true);
          setTimeout(() => setCopiedImg(false), 3000);
        } catch {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${inv.invoice_no}.png`;
          a.click();
          URL.revokeObjectURL(url);
        }
      }, "image/png");
    } catch {
      // Ignore canvas error gracefully
    }
  };

  const statusBadge = (status: InvoiceRecord["status"]) => {
    if (status === "paid")
      return "bg-green-500/15 text-green-700 dark:text-green-400 border-green-500/35";
    if (status === "partial")
      return "bg-amber-500/15 text-amber-400 border-amber-500/30";
    if (status === "void")
      return "bg-zinc-500/20 text-zinc-400 border-zinc-500/30 line-through";
    return "bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/35";
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <FileText className="h-6 w-6 text-emerald-500" />
            Invoices & Combined Billing
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            One combined invoice per billing event.{" "}
            {isOwner
              ? "As Owner, you can edit or delete invoices with full audit history."
              : "Staff can create invoices and collect payments (Edit/Delete restricted to Owner)."}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
        >
          <Plus className="h-4 w-4" />
          New Combined Invoice
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border bg-card/70 p-3.5">
          <div className="text-[11px] uppercase font-semibold text-muted-foreground">
            Invoices Shown
          </div>
          <div className="text-2xl font-bold mt-1">{summary.count}</div>
        </div>
        <div className="rounded-xl border border-green-500/35 bg-green-500/5 p-3.5">
          <div className="text-[11px] uppercase font-semibold text-green-700 dark:text-green-400">
            Received Payments
          </div>
          <div className="text-xl font-bold mt-1 text-green-700 dark:text-green-400">
            {formatCurrency(summary.completedRevenue)}
          </div>
          <div className="text-[10px] text-muted-foreground">
            Completed only, counted once
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
          <div className="text-[11px] uppercase font-semibold text-amber-400">
            Pending Balance
          </div>
          <div className="text-xl font-bold mt-1 text-amber-400">
            {formatCurrency(summary.pendingBalance)}
          </div>
        </div>
        <div className="rounded-xl border bg-card/70 p-3.5">
          <div className="text-[11px] uppercase font-semibold text-muted-foreground">
            Voided
          </div>
          <div className="text-2xl font-bold mt-1">{summary.voidedCount}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border bg-card/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(["all", "paid", "partial", "unpaid", "void"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1.5 rounded-lg border font-medium capitalize transition-colors ${
                statusFilter === st
                  ? "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold"
                  : "bg-background hover:bg-muted text-muted-foreground"
              }`}
            >
              {st}
            </button>
          ))}

          <span className="mx-1 text-muted-foreground">|</span>
          <input
            type="month"
            value={monthFilter}
            disabled={allTime}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border rounded-lg bg-background disabled:opacity-50"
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
          {refreshing && (
            <span className="text-muted-foreground ml-1">Syncing...</span>
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="INV-, Reg #, name, item..."
            className="w-full pl-9 pr-8 py-1.5 text-xs border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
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

      {/* Invoices Table */}
      <div className="rounded-xl border bg-card/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b bg-muted/30 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3">Invoice</th>
                <th className="p-3">Member</th>
                <th className="p-3">Line Items</th>
                <th className="p-3">Total / Paid</th>
                <th className="p-3">Status</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.length > 0 ? (
                filteredInvoices.map((inv) => {
                  const balance =
                    inv.status === "void"
                      ? 0
                      : Math.max(0, inv.total_amount - inv.paid_amount);
                  const mem = inv.members;
                  const memProfile = inv.member_id
                    ? membersById.get(inv.member_id)
                    : undefined;
                  const invPayments = paymentsByInvoice.get(inv.id) || [];
                  const latestCompletedPay = invPayments.find(
                    (p) => (p.status || "completed") === "completed"
                  );
                  const confirmKey = inv.member_id
                    ? buildNotificationDedupeKey(
                        inv.member_id,
                        "payment_confirmation",
                        String(latestCompletedPay?.id || inv.invoice_no)
                      )
                    : "";

                  return (
                    <tr
                      key={inv.id}
                      className={`border-b align-top transition-colors ${
                        inv.status === "void"
                          ? "bg-muted/20 opacity-75"
                          : "hover:bg-muted/20"
                      }`}
                    >
                      <td className="p-3">
                        <div className="font-mono text-xs font-bold text-emerald-500">
                          {inv.invoice_no}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {toDateStr(inv.billing_date)}
                        </div>
                      </td>
                      <td className="p-3">
                        {inv.member_id ? (
                          <Link
                            href={`/protected/members/${inv.member_id}`}
                            className="font-semibold hover:underline"
                          >
                            {mem?.reg_no ? `#${mem.reg_no} ` : ""}
                            {mem?.full_name || "Member"}
                          </Link>
                        ) : (
                          <span className="font-semibold">
                            {mem?.full_name || "Member"}
                          </span>
                        )}
                        <div className="text-[11px] text-muted-foreground">
                          {mem?.phone || "No phone"}
                        </div>
                        {inv.void_reason && (
                          <div className="text-[10px] text-rose-400 mt-1">
                            Void: {inv.void_reason}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-xs space-y-1">
                        {(inv.invoice_items || []).map((it, idx) => (
                          <div
                            key={it.id || idx}
                            className="flex justify-between gap-3 max-w-xs"
                          >
                            <span className="text-muted-foreground truncate">
                              {it.description}
                            </span>
                            <span className="font-mono shrink-0">
                              {formatCurrency(it.amount)}
                            </span>
                          </div>
                        ))}
                        {inv.discount_amount > 0 && (
                          <div className="text-[11px] text-amber-400">
                            Discount: -{formatCurrency(inv.discount_amount)}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-xs">
                        <div className="font-bold">
                          {formatCurrency(inv.total_amount)}
                        </div>
                        <div className="text-green-700 dark:text-green-400">
                          Paid: {formatCurrency(inv.paid_amount)}
                        </div>
                        {balance > 0 && (
                          <div className="text-amber-400 font-semibold">
                            Due: {formatCurrency(balance)}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${statusBadge(
                            inv.status
                          )}`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewing(inv)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border hover:bg-muted"
                          >
                            <Printer className="h-3 w-3" />
                            Receipt
                          </button>

                          {inv.status !== "void" && balance > 0 && (
                            <button
                              type="button"
                              onClick={() => openPayModal(inv)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500/25"
                            >
                              <CreditCard className="h-3 w-3" />
                              Pay
                            </button>
                          )}

                          {inv.status !== "void" &&
                            inv.paid_amount > 0 &&
                            inv.member_id &&
                            mem?.phone && (
                              <WhatsAppAction
                                memberId={inv.member_id}
                                phone={mem.phone}
                                notificationType="payment_confirmation"
                                dedupeKey={confirmKey}
                                label="Confirm"
                                existingNotification={notifByKey.get(confirmKey)}
                                relatedInvoiceId={inv.id}
                                relatedPaymentId={latestCompletedPay?.id || null}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-green-500/35 bg-green-500/10 text-green-700 dark:text-green-400 hover:bg-green-500/20 disabled:opacity-60"
                                message={buildPaymentConfirmationMessage({
                                  gymName,
                                  memberName: mem.full_name || "Member",
                                  invoiceNo: inv.invoice_no,
                                  paidAmount: inv.paid_amount,
                                  totalAmount: inv.total_amount,
                                  dueAmount: balance,
                                  expiryDate: memProfile
                                    ? toDateStr(memProfile.expiry_date, "")
                                    : "",
                                  items: inv.invoice_items || [],
                                })}
                                onLogged={(n) =>
                                  setNotifications((prev) => [
                                    n,
                                    ...prev.filter((x) => x.id !== n.id),
                                  ])
                                }
                              />
                            )}

                          {isOwner && inv.status !== "void" && (
                            <button
                              type="button"
                              onClick={() => openEditModal(inv)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-blue-500/30 text-blue-400 hover:bg-blue-500/10"
                            >
                              <Edit3 className="h-3 w-3" />
                              Edit
                            </button>
                          )}

                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormError("");
                                setDeleteReason("");
                                setDeleting(inv);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-rose-500/30 text-rose-400 hover:bg-rose-500/10"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          )}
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
                    No invoices match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Owner-Only Audit Trail */}
      {isOwner && (
        <div className="rounded-xl border bg-card/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAudit((v) => !v)}
            className="w-full p-4 flex items-center justify-between text-left hover:bg-muted/20"
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Invoice Audit Trail ({auditLogs.length})
            </div>
            <span className="text-xs text-muted-foreground">
              {showAudit ? "Hide" : "Show"}
            </span>
          </button>
          {showAudit && (
            <div className="border-t max-h-72 overflow-y-auto divide-y">
              {auditLogs.length > 0 ? (
                auditLogs.map((log) => (
                  <div key={log.id} className="p-3.5 text-xs space-y-1">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-semibold uppercase text-blue-400">
                        {log.action.replace(/_/g, " ")}
                      </span>
                      <span className="text-muted-foreground">
                        {formatDateTimePKT(log.created_at)} •{" "}
                        {log.actor_email || "owner"}
                      </span>
                    </div>
                    {log.reason && (
                      <div className="text-muted-foreground">
                        Reason: {log.reason}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  No invoice edits or deletions recorded yet.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CREATE COMBINED INVOICE MODAL */}
      {creating && (
        <Modal
          title="New Combined Invoice"
          subtitle="All fees for this billing event appear on ONE invoice."
          onClose={() => setCreating(false)}
        >
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            {formError && <ErrorBox text={formError} />}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Field label="Member *">
                <select
                  required
                  value={createForm.member_id}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, member_id: e.target.value })
                  }
                  className={inputCls}
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.reg_no ? `#${m.reg_no} — ` : ""}
                      {m.full_name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Billing Date *">
                <input
                  type="date"
                  required
                  value={createForm.billing_date}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, billing_date: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Line Items</span>
                <button
                  type="button"
                  onClick={() =>
                    setCreateItems((prev) => [
                      ...prev,
                      { item_type: "other", description: "", amount: "" },
                    ])
                  }
                  className="text-[11px] font-semibold text-emerald-500 hover:underline"
                >
                  + Add Line
                </button>
              </div>
              {createItems.map((it, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-1.5 items-center"
                >
                  <select
                    value={it.item_type}
                    onChange={(e) => {
                      const nextType = e.target.value as InvoiceItemType;
                      setCreateItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                item_type: nextType,
                                description:
                                  row.description || ITEM_TYPE_LABELS[nextType],
                              }
                            : row
                        )
                      );
                    }}
                    className="col-span-4 p-1.5 text-xs border rounded-md bg-background"
                  >
                    {(Object.keys(ITEM_TYPE_LABELS) as InvoiceItemType[]).map(
                      (t) => (
                        <option key={t} value={t}>
                          {ITEM_TYPE_LABELS[t]}
                        </option>
                      )
                    )}
                  </select>
                  <input
                    value={it.description}
                    onChange={(e) =>
                      setCreateItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, description: e.target.value } : row
                        )
                      )
                    }
                    placeholder="Description"
                    className="col-span-4 p-1.5 text-xs border rounded-md bg-background"
                  />
                  <input
                    type="number"
                    min={0}
                    value={it.amount}
                    onChange={(e) =>
                      setCreateItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, amount: e.target.value } : row
                        )
                      )
                    }
                    placeholder="Rs"
                    className="col-span-3 p-1.5 text-xs border rounded-md bg-background"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCreateItems((prev) =>
                        prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                      )
                    }
                    className="col-span-1 flex justify-center text-muted-foreground hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <Field label="Discount (Rs)">
                <input
                  type="number"
                  min={0}
                  value={createForm.discount_amount}
                  onChange={(e) =>
                    setCreateForm({
                      ...createForm,
                      discount_amount: e.target.value,
                    })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label={`Paid Now (blank=${createTotals.total})`}>
                <input
                  type="number"
                  min={0}
                  max={createTotals.total}
                  value={createForm.paid_amount}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, paid_amount: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Method">
                <select
                  value={createForm.payment_method}
                  onChange={(e) =>
                    setCreateForm({
                      ...createForm,
                      payment_method: e.target.value,
                    })
                  }
                  className={inputCls}
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm.value} value={pm.value}>
                      {pm.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <Field label="Notes">
              <input
                value={createForm.notes}
                onChange={(e) =>
                  setCreateForm({ ...createForm, notes: e.target.value })
                }
                placeholder="e.g. Monthly fee + Morning Class"
                className={inputCls}
              />
            </Field>

            <div className="flex items-center justify-between pt-2 border-t text-xs">
              <span>
                Grand Total:{" "}
                <strong className="text-emerald-500 text-sm">
                  {formatCurrency(createTotals.total)}
                </strong>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="px-4 py-2 border rounded-lg hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 font-semibold rounded-lg bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Create Invoice"}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* EDIT INVOICE MODAL (OWNER ONLY) */}
      {editing && (
        <Modal
          title={`Edit Invoice — ${editing.invoice_no}`}
          subtitle="Membership expiration date is NOT modified by editing an invoice."
          onClose={() => setEditing(null)}
        >
          <form onSubmit={handleEditSubmit} className="space-y-3">
            {formError && <ErrorBox text={formError} />}
            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Line Items</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditItems((prev) => [
                      ...prev,
                      { item_type: "other", description: "", amount: "0" },
                    ])
                  }
                  className="text-[11px] font-semibold text-emerald-500 hover:underline"
                >
                  + Add Line
                </button>
              </div>
              {editItems.map((it, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-1.5 items-center"
                >
                  <select
                    value={it.item_type}
                    onChange={(e) => {
                      const nextType = e.target.value as InvoiceItemType;
                      setEditItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, item_type: nextType } : row
                        )
                      );
                    }}
                    className="col-span-4 p-1.5 text-xs border rounded-md bg-background"
                  >
                    {(Object.keys(ITEM_TYPE_LABELS) as InvoiceItemType[]).map(
                      (t) => (
                        <option key={t} value={t}>
                          {ITEM_TYPE_LABELS[t]}
                        </option>
                      )
                    )}
                  </select>
                  <input
                    value={it.description}
                    onChange={(e) =>
                      setEditItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, description: e.target.value } : row
                        )
                      )
                    }
                    className="col-span-4 p-1.5 text-xs border rounded-md bg-background"
                  />
                  <input
                    type="number"
                    min={0}
                    value={it.amount}
                    onChange={(e) =>
                      setEditItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, amount: e.target.value } : row
                        )
                      )
                    }
                    className="col-span-3 p-1.5 text-xs border rounded-md bg-background"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEditItems((prev) =>
                        prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                      )
                    }
                    className="col-span-1 flex justify-center text-muted-foreground hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Discount (Rs)">
                <input
                  type="number"
                  min={0}
                  value={editForm.discount_amount}
                  onChange={(e) =>
                    setEditForm({ ...editForm, discount_amount: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field
                label={`Adjust Paid Amount (current: ${formatCurrency(editing.paid_amount)})`}
              >
                <input
                  type="number"
                  min={0}
                  value={editForm.new_paid_amount}
                  onChange={(e) =>
                    setEditForm({ ...editForm, new_paid_amount: e.target.value })
                  }
                  placeholder="Leave blank to keep unchanged"
                  className={inputCls}
                />
              </Field>
            </div>

            <Field label="Notes">
              <input
                value={editForm.notes}
                onChange={(e) =>
                  setEditForm({ ...editForm, notes: e.target.value })
                }
                className={inputCls}
              />
            </Field>
            <Field label="Reason for Edit (saved in audit log) *">
              <input
                required
                value={editForm.reason}
                onChange={(e) =>
                  setEditForm({ ...editForm, reason: e.target.value })
                }
                placeholder="e.g. Fixed wrong PT amount entered by mistake"
                className={inputCls}
              />
            </Field>

            <div className="flex items-center justify-between pt-2 border-t text-xs">
              <span>
                New Total:{" "}
                <strong className="text-blue-400 text-sm">
                  {formatCurrency(editTotals.total)}
                </strong>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 border rounded-lg hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Invoice Changes"}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* RECORD FOLLOW-UP PAYMENT MODAL */}
      {paying && (
        <Modal
          title={`Record Payment — ${paying.invoice_no}`}
          subtitle={`Remaining balance: ${formatCurrency(
            Math.max(0, paying.total_amount - paying.paid_amount)
          )}`}
          onClose={() => setPaying(null)}
        >
          <form onSubmit={handlePaySubmit} className="space-y-3">
            {formError && <ErrorBox text={formError} />}
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Amount Received (Rs) *">
                <input
                  type="number"
                  required
                  min={1}
                  max={Math.max(0, paying.total_amount - paying.paid_amount)}
                  value={payForm.amount}
                  onChange={(e) =>
                    setPayForm({ ...payForm, amount: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Payment Date *">
                <input
                  type="date"
                  required
                  value={payForm.paid_on}
                  onChange={(e) =>
                    setPayForm({ ...payForm, paid_on: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label="Payment Method">
              <select
                value={payForm.payment_method}
                onChange={(e) =>
                  setPayForm({ ...payForm, payment_method: e.target.value })
                }
                className={inputCls}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.value} value={pm.value}>
                    {pm.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Notes">
              <input
                value={payForm.notes}
                onChange={(e) =>
                  setPayForm({ ...payForm, notes: e.target.value })
                }
                placeholder="e.g. Cleared remaining dues via EasyPaisa"
                className={inputCls}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaying(null)}
                className="px-4 py-2 text-xs border rounded-lg hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {saving ? "Recording..." : "Save Payment"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* DELETE INVOICE MODAL (OWNER ONLY) */}
      {deleting && (
        <Modal
          title={`Delete Invoice — ${deleting.invoice_no}?`}
          subtitle="Removes this invoice and its linked payment from the list permanently."
          onClose={() => setDeleting(null)}
        >
          <div className="space-y-3">
            {formError && <ErrorBox text={formError} />}
            <p className="text-xs text-muted-foreground">
              The member&apos;s <strong>expiration date will stay unchanged</strong>.
              Any linked payment ({formatCurrency(deleting.paid_amount)}) and balance
              due are automatically removed from Revenue & Profit reports.
            </p>
            <Field label="Reason (Optional — saved in Audit Trail)">
              <input
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="e.g. Duplicate entry / member did not pay"
                className={inputCls}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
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
                onClick={handleDeleteSubmit}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-60"
              >
                {saving ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* RECEIPT PREVIEW MODAL (Print / PDF, Copy Image, WhatsApp) */}
      {viewing && (
        <Modal
          title={`Receipt Preview — ${viewing.invoice_no}`}
          onClose={() => setViewing(null)}
        >
          <div className="space-y-4">
            <div className="p-4 rounded-lg border bg-white text-black font-mono text-xs space-y-2 max-h-[55vh] overflow-y-auto">
              <div className="text-center border-b border-dashed border-gray-400 pb-2">
                <img
                  src="/logo.png"
                  alt={gymName}
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="h-12 w-auto mx-auto mb-1 object-contain"
                />
                <div className="font-bold text-base">{gymName}</div>
                {gym.address && <div className="text-[11px]">{gym.address}</div>}
                {gym.phone && <div className="text-[11px]">Tel: {gym.phone}</div>}
              </div>

              {viewing.status === "void" && (
                <div className="border-2 border-red-600 text-red-700 text-center font-bold py-1">
                  VOIDED RECEIPT
                </div>
              )}

              <div className="flex justify-between">
                <span>Invoice #:</span>
                <span className="font-bold">{viewing.invoice_no}</span>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>{toDateStr(viewing.billing_date)}</span>
              </div>
              {viewing.members?.reg_no && (
                <div className="flex justify-between">
                  <span>Reg #:</span>
                  <span className="font-bold">#{viewing.members.reg_no}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Member:</span>
                <span className="font-bold">
                  {viewing.members?.full_name || "Member"}
                </span>
              </div>

              <div className="border-t border-dashed border-gray-400 pt-2 space-y-1">
                {(viewing.invoice_items || []).map((it, i) => (
                  <div key={it.id || i} className="flex justify-between gap-2">
                    <span>{it.description}</span>
                    <span>Rs. {Number(it.amount).toLocaleString("en-US")}</span>
                  </div>
                ))}
              </div>

              <div className="border-t border-dashed border-gray-400 pt-2 space-y-1">
                {viewing.discount_amount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount:</span>
                    <span>
                      -Rs. {viewing.discount_amount.toLocaleString("en-US")}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold">
                  <span>GRAND TOTAL:</span>
                  <span>
                    Rs. {viewing.total_amount.toLocaleString("en-US")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Paid:</span>
                  <span className="font-bold">
                    Rs. {viewing.paid_amount.toLocaleString("en-US")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Balance Due:</span>
                  <span>
                    Rs.{" "}
                    {(viewing.status === "void"
                      ? 0
                      : Math.max(0, viewing.total_amount - viewing.paid_amount)
                    ).toLocaleString("en-US")}
                  </span>
                </div>
              </div>

              <div className="border-t border-dashed border-gray-400 pt-2 text-[10px] leading-snug text-gray-800">
                <div className="font-bold text-center">
                  IMPORTANT MEMBERSHIP POLICY
                </div>
                <ol className="list-decimal pl-4 space-y-0.5 mt-1">
                  <li>All Membership Fees Are Strictly Non-Refundable.</li>
                  <li>
                    Memberships Are Non-Transferable and Cannot Be Transferred
                    to Any Other Person.
                  </li>
                  <li>
                    No Membership Adjustments, Extensions, or Fee Adjustments
                    Will Be Allowed.
                  </li>
                </ol>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                onClick={() => handlePrintReceipt(viewing)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-primary text-primary-foreground"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / PDF
              </button>
              <button
                type="button"
                onClick={() => handleCopyReceiptPng(viewing)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-500"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedImg ? "✓ Copied!" : "Copy Image"}
              </button>
              <button
                type="button"
                disabled={!viewing.members?.phone}
                onClick={() => handleOpenWhatsAppFromReceipt(viewing)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-green-600 text-white hover:bg-green-500 disabled:opacity-50"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {viewing.members?.phone ? "WhatsApp" : "No Phone"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Compact Auto-Dismissing Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 max-w-xs rounded-lg border px-3 py-2 shadow-lg space-y-1.5 ${
            toast.tone === "error"
              ? "bg-red-950/95 border-red-500/50 text-red-100"
              : "bg-card border-green-500/40 text-foreground"
          }`}
        >
          <div className="flex items-start justify-between gap-2 text-xs font-medium">
            <div className="flex items-start gap-1.5">
              <CheckCircle2
                className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${
                  toast.tone === "error" ? "text-red-400" : "text-green-500"
                }`}
              />
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="opacity-60 hover:opacity-100 mt-0.5"
              aria-label="Close"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          {toast.wa && (
            <div className="flex justify-end">
              <WhatsAppAction
                memberId={toast.wa.memberId}
                phone={toast.wa.phone}
                notificationType="payment_confirmation"
                dedupeKey={toast.wa.dedupeKey}
                message={toast.wa.message}
                label="Send Payment Confirmation"
                relatedInvoiceId={toast.wa.invoiceId}
                relatedPaymentId={toast.wa.paymentId}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-green-500/35 bg-green-500/10 text-green-700 dark:text-green-400 hover:bg-green-500/20 disabled:opacity-60"
                onLogged={(n) =>
                  setNotifications((prev) => [
                    n,
                    ...prev.filter((x) => x.id !== n.id),
                  ])
                }
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const inputCls =
  "w-full p-2 text-xs border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/40";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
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
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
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
        className="w-full max-w-xl rounded-xl border bg-card p-5 shadow-2xl space-y-4 my-auto max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-2 border-b pb-3">
          <div>
            <h2 className="font-bold text-base">{title}</h2>
            {subtitle && (
              <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
            )}
          </div>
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
