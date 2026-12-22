"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface InvoiceButtonProps {
  invoiceNo: string;
  gymName: string;
  gymPhone?: string;
  gymAddress?: string;
  memberRegNo?: string;
  memberName: string;
  memberPhone?: string;
  amount: number;
  dueAmount?: number;
  paidOn: string;
  notes?: string;
}

function formatWaPhone(rawPhone?: string) {
  if (!rawPhone) return "";
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("03") && digits.length === 11) return "92" + digits.slice(1);
  return digits;
}

export function InvoiceButton({
  invoiceNo,
  gymName,
  gymPhone,
  gymAddress,
  memberRegNo,
  memberName,
  memberPhone,
  amount,
  dueAmount = 0,
  paidOn,
  notes = "Membership Fee",
}: InvoiceButtonProps) {
  const [open, setOpen] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const cleanRegNo = (memberRegNo || "").trim();
  const waPhone = formatWaPhone(memberPhone);

  const waLines = [
    `*${gymName.trim()}*`,
    gymAddress ? gymAddress.trim() : "",
    gymPhone ? `Tel: ${gymPhone.trim()}` : "",
    `------------------------`,
    `Receipt No: ${invoiceNo}`,
    `Date: ${paidOn}`,
    cleanRegNo ? `Reg #: ${cleanRegNo}` : "",
    `Member: ${memberName.trim()}`,
    `Details: ${notes.trim()}`,
    `*Amount Paid: Rs. ${amount.toLocaleString()}*`,
    dueAmount > 0
      ? `Remaining Due: Rs. ${dueAmount.toLocaleString()}`
      : `Status: PAID IN FULL`,
    `------------------------`,
    `*IMPORTANT MEMBERSHIP POLICY*`,
    `1. All Membership Fees Are Strictly Non-Refundable.`,
    `2. Memberships Are Non-Transferable and Cannot Be Transferred to Any Other Person.`,
    `3. No Membership Adjustments, Extensions, or Fee Adjustments Will Be Allowed.`,
    `------------------------`,
    `Thank you for training with us!`,
  ].filter(Boolean);

  const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(
    waLines.join("\n")
  )}`;

  const handlePrint = () => {
    const printWin = window.open("", "_blank", "width=420,height=720");
    if (!printWin) return;
    const logoUrl = `${window.location.origin}/logo.png`;

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Receipt ${invoiceNo}</title>
          <style>
            body {
              font-family: 'Courier New', Courier, monospace;
              padding: 20px;
              max-width: 320px;
              margin: 0 auto;
              color: #000;
            }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .logo { max-height: 60px; max-width: 140px; object-fit: contain; margin: 0 auto 8px; display: block; }
            .line { border-top: 1px dashed #000; margin: 10px 0; }
            .row { display: flex; justify-content: space-between; gap: 12px; margin: 5px 0; font-size: 13px; }
            .row span:first-child { flex-shrink: 0; }
            .row span:last-child { text-align: right; word-break: break-word; }
            .total { font-size: 16px; font-weight: bold; margin-top: 8px; }
            .policy { font-size: 10px; line-height: 1.4; margin-top: 8px; }
            .policy-title { font-weight: bold; text-align: center; margin-bottom: 4px; font-size: 11px; }
            .policy ol { margin: 0; padding-left: 16px; }
            .policy li { margin-bottom: 3px; }
            @media print {
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <div class="center">
            <img src="${logoUrl}" alt="${gymName}" class="logo" onerror="this.style.display='none'" />
            <div class="bold" style="font-size:18px;">${gymName}</div>
            ${gymAddress ? `<div style="font-size:11px;">${gymAddress}</div>` : ""}
            ${gymPhone ? `<div style="font-size:11px;">Tel: ${gymPhone}</div>` : ""}
          </div>
          <div class="line"></div>
          <div class="row"><span>Receipt No:</span><span class="bold">${invoiceNo}</span></div>
          <div class="row"><span>Date:</span><span>${paidOn}</span></div>
          ${cleanRegNo ? `<div class="row"><span>Reg #:</span><span class="bold">${cleanRegNo}</span></div>` : ""}
          <div class="row"><span>Member:</span><span class="bold">${memberName}</span></div>
          ${memberPhone ? `<div class="row"><span>Phone:</span><span>${memberPhone}</span></div>` : ""}
          <div class="line"></div>
          <div class="row"><span>Description:</span><span>${notes}</span></div>
          <div class="row total"><span>PAID:</span><span>Rs. ${amount.toLocaleString()}</span></div>
          ${
            dueAmount > 0
              ? `<div class="row"><span>Remaining Due:</span><span>Rs. ${dueAmount.toLocaleString()}</span></div>`
              : `<div class="row"><span>Balance:</span><span>Rs. 0 (Cleared)</span></div>`
          }
          <div class="line"></div>
          <div class="policy">
            <div class="policy-title">IMPORTANT MEMBERSHIP POLICY</div>
            <ol>
              <li>All Membership Fees Are Strictly Non-Refundable.</li>
              <li>Memberships Are Non-Transferable and Cannot Be Transferred to Any Other Person.</li>
              <li>No Membership Adjustments, Extensions, or Fee Adjustments Will Be Allowed.</li>
            </ol>
          </div>
          <div class="line"></div>
          <div class="center" style="font-size:11px; margin-top:10px;">
            Official Payment Receipt<br/>${gymName}
          </div>
          <script>
            window.onload = function() { window.print(); };
          </script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const handleCopyReceiptImage = async () => {
    try {
      const hasRegNo = Boolean(cleanRegNo);
      const regExtraH = hasRegNo ? 28 : 0;
      const cleanNotes = notes.trim() || "Membership Fee";
      const scale = 2;
      const width = 400;

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Measure wrapped Details lines before resizing (resizing resets ctx)
      ctx.font = "12px sans-serif";
      const maxDetailsWidth = 250;
      const words = cleanNotes.split(/\s+/);
      const detailLines: string[] = [];
      let currentLine = "";

      for (const word of words) {
        const testLine = currentLine ? `${currentLine} ${word}` : word;
        if (ctx.measureText(testLine).width <= maxDetailsWidth) {
          currentLine = testLine;
        } else {
          if (currentLine) detailLines.push(currentLine);
          currentLine = word;
        }
      }
      if (currentLine) detailLines.push(currentLine);

      const linesToDraw =
        detailLines.length > 0 ? detailLines.slice(0, 4) : [cleanNotes];
      if (detailLines.length > 4) {
        const last = linesToDraw[3];
        linesToDraw[3] =
          last.length > 30 ? `${last.slice(0, 30)}...` : `${last}...`;
      }

      const lineHeight = 16;
      const notesExtraH = Math.max(0, linesToDraw.length - 1) * lineHeight;
      const totalExtraH = regExtraH + notesExtraH;
      const height = 620 + totalExtraH;

      canvas.width = width * scale;
      canvas.height = height * scale;
      ctx.scale(scale, scale);

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = "#10b981";
      ctx.fillRect(0, 0, width, 10);

      // Load client logo onto canvas
      let yOffset = 0;
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          const maxH = 54;
          const maxW = 140;
          const ratio = Math.min(maxW / img.width, maxH / img.height);
          const drawW = img.width * ratio;
          const drawH = img.height * ratio;
          ctx.drawImage(img, (width - drawW) / 2, 22, drawW, drawH);
          yOffset = 62;
          resolve();
        };
        img.onerror = () => resolve();
        img.src = "/logo.png";
      });

      ctx.fillStyle = "#09090b";
      ctx.font = "bold 20px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(gymName, width / 2, 46 + yOffset);

      ctx.fillStyle = "#52525b";
      ctx.font = "12px sans-serif";
      if (gymAddress) ctx.fillText(gymAddress.slice(0, 50), width / 2, 66 + yOffset);
      if (gymPhone) ctx.fillText(`Tel: ${gymPhone}`, width / 2, 84 + yOffset);

      ctx.strokeStyle = "#d4d4d8";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(24, 102 + yOffset);
      ctx.lineTo(width - 24, 102 + yOffset);
      ctx.stroke();
      ctx.setLineDash([]);

      const drawRow = (label: string, val: string, y: number, boldVal = false) => {
        ctx.textAlign = "left";
        ctx.fillStyle = "#71717a";
        ctx.font = "13px sans-serif";
        ctx.fillText(label, 28, y + yOffset);

        ctx.textAlign = "right";
        ctx.fillStyle = "#09090b";
        ctx.font = boldVal ? "bold 13px sans-serif" : "13px sans-serif";
        ctx.fillText(val, width - 28, y + yOffset);
      };

      drawRow("Receipt No", invoiceNo, 132, true);
      drawRow("Date", paidOn, 160);
      if (hasRegNo) {
        drawRow("Reg #", cleanRegNo, 188, true);
      }
      drawRow("Member", memberName, 188 + regExtraH, true);

      // Wrapped Details rows
      ctx.textAlign = "left";
      ctx.fillStyle = "#71717a";
      ctx.font = "13px sans-serif";
      ctx.fillText("Details", 28, 216 + regExtraH + yOffset);

      ctx.textAlign = "right";
      ctx.fillStyle = "#09090b";
      ctx.font = "12px sans-serif";
      linesToDraw.forEach((line, idx) => {
        ctx.fillText(line, width - 28, 216 + regExtraH + idx * lineHeight + yOffset);
      });

      ctx.fillStyle = "#ecfdf5";
      ctx.fillRect(24, 240 + totalExtraH + yOffset, width - 48, 52);
      ctx.textAlign = "left";
      ctx.fillStyle = "#065f46";
      ctx.font = "bold 14px sans-serif";
      ctx.fillText("AMOUNT PAID", 38, 271 + totalExtraH + yOffset);

      ctx.textAlign = "right";
      ctx.fillStyle = "#059669";
      ctx.font = "bold 20px sans-serif";
      ctx.fillText(`Rs. ${amount.toLocaleString()}`, width - 38, 273 + totalExtraH + yOffset);

      drawRow(
        "Remaining Balance",
        dueAmount > 0
          ? `Rs. ${dueAmount.toLocaleString()}`
          : "Rs. 0 (Paid in Full)",
        320 + totalExtraH,
        true
      );

      ctx.fillStyle = "#f4f4f5";
      ctx.fillRect(24, 344 + totalExtraH + yOffset, width - 48, 162);
      ctx.strokeStyle = "#e4e4e7";
      ctx.strokeRect(24, 344 + totalExtraH + yOffset, width - 48, 162);

      ctx.textAlign = "center";
      ctx.fillStyle = "#18181b";
      ctx.font = "bold 11px sans-serif";
      ctx.fillText("IMPORTANT MEMBERSHIP POLICY", width / 2, 366 + totalExtraH + yOffset);

      ctx.textAlign = "left";
      ctx.fillStyle = "#3f3f46";
      ctx.font = "10.5px sans-serif";
      ctx.fillText("1. All Membership Fees Are Strictly Non-Refundable.", 36, 390 + totalExtraH + yOffset);
      ctx.fillText("2. Memberships Are Non-Transferable and Cannot Be", 36, 412 + totalExtraH + yOffset);
      ctx.fillText("   Transferred to Any Other Person.", 36, 427 + totalExtraH + yOffset);
      ctx.fillText("3. No Membership Adjustments, Extensions, or Fee", 36, 449 + totalExtraH + yOffset);
      ctx.fillText("   Adjustments Will Be Allowed.", 36, 464 + totalExtraH + yOffset);

      ctx.textAlign = "center";
      ctx.fillStyle = "#71717a";
      ctx.font = "11px sans-serif";
      ctx.fillText(
        `Official Gym Payment Receipt • ${gymName}`,
        width / 2,
        534 + totalExtraH + yOffset
      );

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
          a.download = `${invoiceNo}.png`;
          a.click();
          URL.revokeObjectURL(url);
        }
      }, "image/png");
    } catch {
      // Ignore canvas error
    }
  };

  return (
    <>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="px-2 py-1 text-xs font-medium border rounded hover:bg-muted"
        >
          Print
        </button>
        {waPhone && (
          <a
            href={waUrl}
            target="_blank"
            rel="noreferrer"
            className="px-2 py-1 text-xs font-medium bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 rounded hover:bg-emerald-500/25"
          >
            WA Text
          </a>
        )}
      </div>

      {mounted &&
        open &&
        createPortal(
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-xl border bg-background p-5 shadow-2xl space-y-4 my-auto"
            >
              <div className="flex items-center justify-between border-b pb-3">
                <span className="font-bold text-sm">Receipt Preview</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2 py-1 text-xs font-medium rounded-md border hover:bg-muted text-muted-foreground hover:text-foreground"
                >
                  ✕ Close
                </button>
              </div>

              <div className="p-4 rounded-lg border bg-white text-black font-mono text-xs space-y-2 max-h-[60vh] overflow-y-auto">
                <div className="text-center border-b border-dashed border-gray-400 pb-2">
                  <img
                    src="/logo.png"
                    alt={gymName}
                    className="h-12 w-auto mx-auto mb-1.5 object-contain"
                  />
                  <div className="font-bold text-base">{gymName}</div>
                  {gymAddress && <div className="text-[11px]">{gymAddress}</div>}
                  {gymPhone && <div className="text-[11px]">Tel: {gymPhone}</div>}
                </div>

                <div className="flex justify-between">
                  <span>Receipt No:</span>
                  <span className="font-bold">{invoiceNo}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span>{paidOn}</span>
                </div>
                {cleanRegNo && (
                  <div className="flex justify-between">
                    <span>Reg #:</span>
                    <span className="font-bold">{cleanRegNo}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Member:</span>
                  <span className="font-bold">{memberName}</span>
                </div>

                <div className="border-t border-dashed border-gray-400 pt-2 flex justify-between gap-3">
                  <span className="shrink-0">Details:</span>
                  <span className="text-right break-words">{notes}</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-1">
                  <span>PAID:</span>
                  <span>Rs. {amount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span>Remaining Due:</span>
                  <span>Rs. {dueAmount.toLocaleString()}</span>
                </div>

                <div className="border-t border-dashed border-gray-400 pt-2 space-y-1 text-[10px] leading-snug text-gray-800">
                  <div className="font-bold text-center text-[10.5px]">
                    IMPORTANT MEMBERSHIP POLICY
                  </div>
                  <ol className="list-decimal pl-4 space-y-0.5">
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

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="py-2 bg-primary text-primary-foreground rounded-lg text-xs font-semibold"
                >
                  Print / PDF
                </button>
                <button
                  type="button"
                  onClick={handleCopyReceiptImage}
                  className="py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700"
                >
                  {copiedImg ? "✓ Copied!" : "Copy Image"}
                </button>
                {waPhone && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2 text-center bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700"
                  >
                    Open WhatsApp
                  </a>
                )}
              </div>
              <p className="text-[11px] text-center text-muted-foreground">
                Click outside or press <strong>ESC</strong> to close •{" "}
                <strong>Copy Image</strong> + <strong>Ctrl+V</strong> in WhatsApp
              </p>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
