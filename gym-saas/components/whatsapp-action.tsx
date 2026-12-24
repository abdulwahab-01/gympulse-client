"use client";

import { useState } from "react";
import { Check, MessageCircle } from "lucide-react";
import {
  buildWaUrl,
  type NotificationRecord,
} from "@/lib/gym-helpers";

interface WhatsAppActionProps {
  memberId: string;
  phone: string | null | undefined;
  notificationType: NotificationRecord["notification_type"];
  dedupeKey: string;
  message: string;
  label: string;
  className?: string;
  existingNotification?: NotificationRecord | null;
  relatedInvoiceId?: string | null;
  relatedPaymentId?: string | null;
  onLogged?: (notif: NotificationRecord) => void;
}

export function WhatsAppAction({
  memberId,
  phone,
  notificationType,
  dedupeKey,
  message,
  label,
  className = "",
  existingNotification,
  relatedInvoiceId,
  relatedPaymentId,
  onLogged,
}: WhatsAppActionProps) {
  const [busy, setBusy] = useState(false);
  const [localNotif, setLocalNotif] = useState<NotificationRecord | null>(
    existingNotification || null
  );

  const notif = existingNotification || localNotif;
  const waUrl = buildWaUrl(phone, message);
  if (!waUrl) return null;

  const handleOpen = async () => {
    if (notif) {
      const ok = window.confirm(
        `This message was already logged (${notif.status === "sent" ? "Marked Sent" : "Opened in WhatsApp"}). Open WhatsApp again anyway?`
      );
      if (!ok) return;
      window.open(waUrl, "_blank", "noopener,noreferrer");
      return;
    }

    // Open synchronously so browsers don't block the WhatsApp tab as a popup
    window.open(waUrl, "_blank", "noopener,noreferrer");
    setBusy(true);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_notification",
          member_id: memberId,
          notification_type: notificationType,
          dedupe_key: dedupeKey,
          recipient_phone: phone || "",
          message_body: message,
          related_invoice_id: relatedInvoiceId || null,
          related_payment_id: relatedPaymentId || null,
        }),
      });
      const data = await res.json();
      if (data.ok && data.notification) {
        setLocalNotif(data.notification);
        onLogged?.(data.notification);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMarkSent = async () => {
    if (!notif?.id || notif.status === "sent") return;
    setBusy(true);
    try {
      const res = await fetch("/api/gym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_notification_sent",
          notification_id: notif.id,
        }),
      });
      const data = await res.json();
      if (data.ok && data.notification) {
        setLocalNotif(data.notification);
        onLogged?.(data.notification);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={handleOpen}
        disabled={busy}
        className={
          className ||
          "inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20 disabled:opacity-60"
        }
      >
        <MessageCircle className="h-3 w-3" />
        <span>{notif?.status === "sent" ? `${label} ✓` : label}</span>
      </button>

      {notif && notif.status !== "sent" && (
        <button
          type="button"
          onClick={handleMarkSent}
          disabled={busy}
          title="Confirm you tapped Send in WhatsApp"
          className="inline-flex items-center gap-0.5 px-1.5 py-1 text-[10px] font-medium rounded-md border border-blue-500/30 text-blue-400 hover:bg-blue-500/10"
        >
          <Check className="h-3 w-3" />
          Sent?
        </button>
      )}
    </span>
  );
}
