import { SubmitButton } from "@/components/submit-button";
import { InvoiceButton } from "@/components/invoice-button";
import { TrainerShiftFields } from "@/components/trainer-shift-fields";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { ThemeSwitcher } from "@/components/theme-switcher";

const COUNTRY_CODES = [
  { code: "92", label: "PK (+92)" },
  { code: "971", label: "UAE (+971)" },
  { code: "966", label: "KSA (+966)" },
  { code: "44", label: "UK (+44)" },
  { code: "1", label: "US/CA (+1)" },
  { code: "91", label: "IN (+91)" },
  { code: "974", label: "QA (+974)" },
  { code: "965", label: "KW (+965)" },
  { code: "968", label: "OM (+968)" },
  { code: "61", label: "AU (+61)" },
];

const PLAN_TYPES = [
  { value: "With Cardio", label: "Gym Fee (With Cardio)" },
  { value: "Without Cardio", label: "Gym Fee (Without Cardio)" },
];

type ParsedTraining = {
  shift: "morning" | "evening" | "";
  mode: "pt" | "class" | "";
  classEnrolled: boolean;
  optionKey: "" | "morning_pt" | "morning_class" | "evening_pt";
};

function parseTrainingOption(raw: string | null | undefined): ParsedTraining {
  const clean = (raw || "").trim().toLowerCase();
  if (clean === "morning_pt") {
    return {
      shift: "morning",
      mode: "pt",
      classEnrolled: false,
      optionKey: "morning_pt",
    };
  }
  if (clean === "morning_class") {
    return {
      shift: "morning",
      mode: "class",
      classEnrolled: true,
      optionKey: "morning_class",
    };
  }
  if (clean === "evening_pt") {
    return {
      shift: "evening",
      mode: "pt",
      classEnrolled: false,
      optionKey: "evening_pt",
    };
  }
  return { shift: "", mode: "", classEnrolled: false, optionKey: "" };
}

function getTrainingOptionFromMember(
  trainerShift: string | null | undefined,
  classEnrolled: boolean | null | undefined
): "" | "morning_pt" | "morning_class" | "evening_pt" {
  const cleanShift = (trainerShift || "").trim().toLowerCase();
  if (cleanShift === "morning") {
    return classEnrolled ? "morning_class" : "morning_pt";
  }
  if (cleanShift === "evening") {
    return "evening_pt";
  }
  return "";
}

function normalizeShift(
  raw: string | null | undefined
): "morning" | "evening" | "" {
  const clean = (raw || "").trim().toLowerCase();
  if (clean === "morning") return "morning";
  if (clean === "evening") return "evening";
  return "";
}

function parseOptionalAmount(raw: string): {
  value: number;
  isNil: boolean;
  invalid: boolean;
} {
  const clean = raw.trim().toLowerCase();
  if (
    !clean ||
    clean === "nil" ||
    clean === "n/a" ||
    clean === "na" ||
    clean === "none" ||
    clean === "-"
  ) {
    return { value: 0, isNil: true, invalid: false };
  }
  const num = Number(clean.replace(/,/g, ""));
  if (!Number.isFinite(num) || num < 0) {
    return { value: 0, isNil: false, invalid: true };
  }
  return { value: num, isNil: num === 0, invalid: false };
}

function formatInternationalPhone(rawPhone: string, countryCode = "92") {
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";
  if (rawPhone.trim().startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  if (countryCode === "92" && digits.startsWith("03") && digits.length === 11) {
    return "92" + digits.slice(1);
  }
  if (digits.startsWith(countryCode) && digits.length > 10) {
    return digits;
  }
  const trimmed = digits.startsWith("0") ? digits.slice(1) : digits;
  return `${countryCode}${trimmed}`;
}

function formatTimePKT(val: unknown) {
  if (!val) return "";
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function safeReturnTo(raw: string) {
  return raw && raw.startsWith("/protected") ? raw : "/protected";
}

function withNotice(
  baseHref: string,
  notice: Record<string, string>,
  hash = ""
) {
  const cleanBase = safeReturnTo(baseHref).split("#")[0];
  const [path, existingQs = ""] = cleanBase.split("?");
  const params = new URLSearchParams(existingQs);
  Object.entries(notice).forEach(([k, v]) => {
    if (v) params.set(k, v);
    else params.delete(k);
  });
  const qs = params.toString();
  return `${qs ? `${path}?${qs}` : path}${hash ? `#${hash}` : ""}`;
}

function buildWelcomeMessage(
  gymName: string,
  memberName: string,
  joinDate: string,
  expiryDate: string,
  regNo?: number | string | null
) {
  const regLine = regNo ? [`Reg #: ${regNo}`] : [];
  return [
    `Assalam-o-Alaikum *${memberName}*!`,
    `Welcome to *${gymName}*! Your membership has been successfully registered.`,
    ``,
    ...regLine,
    `Joining Date: ${joinDate}`,
    `Valid Until: ${expiryDate}`,
    ``,
    `*IMPORTANT NOTES / GYM RULES:*`,
    `1. Smoking and food is strictly not allowed in the premises.`,
    `2. Weights should return to rack after use.`,
    `3. Don't drop the weights on the floor.`,
    `4. Dress should be appropriate for gym.`,
    `5. Useless sittings not allowed.`,
    `6. Friends and kids not allowed.`,
    `7. Fee should be paid before and till your joining date.`,
    `8. Person is responsible for any damage and loss.`,
    `9. Membership rights are reserved.`,
    `10. Paid fee is not refundable and adjustable.`,
    `11. Kids and friends not allowed in game area.`,
    ``,
    `Thank you for joining *${gymName}*!`,
  ].join("\n");
}

function buildFeeReminderMessage({
  gymName,
  memberName,
  expiryDate,
  dueAmount = 0,
  mode = "active",
  daysLeft,
  paymentAccounts = "",
}: {
  gymName: string;
  memberName: string;
  expiryDate: string;
  dueAmount?: number;
  mode?: "active" | "expiring" | "expired" | "inactive";
  daysLeft?: number;
  paymentAccounts?: string;
}) {
  const dueLine =
    dueAmount > 0
      ? ` Pending balance due: Rs. ${dueAmount.toLocaleString()}.`
      : "";

  // Active members with more than 2 days left and no dues get a simple validity confirmation
  if (mode === "active" && dueAmount <= 0) {
    return [
      `Assalam-o-Alaikum ${memberName}, your membership at ${gymName} is active and valid until ${expiryDate}.`,
      ``,
      `Thank you for training with us!`,
      `*${gymName}*`,
    ].join("\n");
  }

  let statusLine = `Assalam-o-Alaikum ${memberName}, your membership at ${gymName} expires on ${expiryDate}.${dueLine}`;
  if (mode === "expired") {
    statusLine = `Assalam-o-Alaikum ${memberName}, your membership at ${gymName} expired on ${expiryDate}.${dueLine}`;
  } else if (mode === "expiring") {
    const timingText =
      daysLeft === 0
        ? `expires today (${expiryDate})`
        : daysLeft === 1
        ? `is going to expire tomorrow (on ${expiryDate})`
        : `is going to expire in ${daysLeft ?? 2} days (on ${expiryDate})`;
    statusLine = `Assalam-o-Alaikum ${memberName}, Reminder: Your membership at ${gymName} ${timingText}.${dueLine}`;
  } else if (mode === "inactive") {
    statusLine = `Assalam-o-Alaikum ${memberName}, your membership at ${gymName} is currently inactive${
      expiryDate ? ` (last valid: ${expiryDate})` : ""
    }.${dueLine}`;
  }

  const lines = [
    statusLine,
    ``,
    `Please submit your fee at the reception counter or pay online.`,
  ];

  const cleanAccounts = paymentAccounts.trim();
  if (cleanAccounts) {
    lines.push(``, `*Online Payment Accounts:*`, cleanAccounts);
  }

  lines.push(
    ``,
    `If you pay online, kindly share the payment screenshot here so we can confirm and update your membership.`,
    ``,
    `Thank you!`,
    `*${gymName}*`
  );

  return lines.join("\n");
}

function parseOptionalPositiveInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function formatPlanOption(p: {
  name?: string | null;
  plan_type?: string | null;
  duration_days?: number | null;
  price?: number | null;
}) {
  const typeTag = p.plan_type ? ` • ${p.plan_type}` : "";
  return `${p.name || "Plan"}${typeTag} (${Number(
    p.duration_days || 30
  )}d | Rs. ${Number(p.price || 0).toLocaleString()})`;
}

function getPaymentBadge(
  paymentType?: string | null,
  trainerShift?: string | null
) {
  if (paymentType === "class") {
    return {
      label: "CLASS • Morning",
      className: "bg-amber-500/15 text-amber-400 border border-amber-500/30",
    };
  }
  if (paymentType === "pt") {
    if (trainerShift === "morning") {
      return {
        label: "PT • Morning",
        className: "bg-cyan-500/15 text-cyan-400 border border-cyan-500/30",
      };
    }
    if (trainerShift === "evening") {
      return {
        label: "PT • Evening",
        className:
          "bg-indigo-500/15 text-indigo-400 border border-indigo-500/30",
      };
    }
    return {
      label: "PT",
      className: "bg-cyan-500/15 text-cyan-400 border border-cyan-500/30",
    };
  }
  return {
    label: "GYM",
    className:
      "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20",
  };
}

export default async function ProtectedDashboard({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    q?: string;
    invQ?: string;
    inactQ?: string;
    attDate?: string;
    attFilter?: string;
    attQ?: string;
    attMember?: string;
    filter?: string;
    period?: string;
    month?: string;
    from?: string;
    to?: string;
    edit?: string;
    activate?: string;
    editGym?: string;
    gateStatus?: "granted" | "denied";
    gateMsg?: string;
    welcomeName?: string;
    welcomePhone?: string;
    welcomeJoin?: string;
    welcomeExpiry?: string;
    welcomeReg?: string;
  }>;
}) {
  const {
    error: errorMessage,
    q = "",
    invQ = "",
    inactQ = "",
    attDate = "",
    attFilter = "all",
    attQ = "",
    attMember = "",
    filter = "all",
    period = "current_month",
    month = "",
    from = "",
    to = "",
    edit = "",
    activate = "",
    editGym = "",
    gateStatus,
    gateMsg,
    welcomeName = "",
    welcomePhone = "",
    welcomeJoin = "",
    welcomeExpiry = "",
    welcomeReg = "",
  } = await searchParams;

  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user;

  if (!user) {
    redirect("/auth/login");
  }

  const userEmail = (user.email || "").trim().toLowerCase();

  // Check if user is Owner OR Manager of a gym
  const { data: gym, error: fetchError } = await supabase
    .from("gyms")
    .select("*")
    .or(`owner_id.eq.${user.id},manager_email.eq.${userEmail}`)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const isOwner = gym ? gym.owner_id === user.id : true;
  const isManager = !isOwner;

  async function createGym(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) redirect("/auth/login");

    const { data: existingGym } = await supabase
      .from("gyms")
      .select("id")
      .eq("owner_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!existingGym) {
      const countryCode = (formData.get("country_code") as string) || "92";
      const rawPhone = (formData.get("phone") as string) || "";
      const fullPhone = formatInternationalPhone(rawPhone, countryCode);

      const { error: insertError } = await supabase.from("gyms").insert({
        owner_id: user.id,
        name: formData.get("name") as string,
        phone: fullPhone ? `+${fullPhone}` : "",
        address: formData.get("address") as string,
      });

      if (insertError && !insertError.message.includes("duplicate")) {
        redirect(`/protected?error=${encodeURIComponent(insertError.message)}`);
      }
    }

    revalidatePath("/protected");
  }

  if (!gym) {
    return (
      <div className="max-w-md mx-auto mt-10 p-6 border border-emerald-500/20 bg-card/80 backdrop-blur-md rounded-xl shadow-xl space-y-4">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs font-medium">
          ● Quick Setup
        </div>
        <h1 className="text-2xl font-bold">Set Up Your Gym</h1>
        <p className="text-sm text-muted-foreground">
          Enter your gym details to unlock your management dashboard.
        </p>

        {(errorMessage || fetchError) && (
          <div className="p-3 text-sm text-red-500 bg-red-500/10 border border-red-500/20 rounded-lg">
            <strong>Error:</strong> {errorMessage || fetchError?.message}
          </div>
        )}

        <form action={createGym} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Gym Name *</label>
            <input
              name="name"
              required
              placeholder="Cardio Up Fitness"
              className="w-full p-2.5 border rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Country & WhatsApp Number
            </label>
            <div className="flex gap-2">
              <select
                name="country_code"
                defaultValue="92"
                className="p-2.5 border rounded-lg bg-background/80 text-sm"
              >
                {COUNTRY_CODES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                name="phone"
                placeholder="3001234567"
                className="w-full p-2.5 border rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Address / City
            </label>
            <input
              name="address"
              placeholder="Main Boulevard, Lahore"
              className="w-full p-2.5 border rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <SubmitButton
            pendingText="Creating Gym..."
            className="w-full py-2.5 px-4 bg-gradient-to-r from-emerald-500 to-teal-500 text-zinc-950 font-semibold rounded-lg shadow-lg shadow-emerald-500/20 hover:opacity-95 transition-opacity"
          >
            Save & Open Dashboard
          </SubmitButton>
        </form>
      </div>
    );
  }

  const gymId = String(gym.id);
  const gymPaymentAccounts = String(gym.payment_accounts || "");
  const now = new Date();
  const pktNow = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  const todayStr = pktNow.toISOString().split("T")[0];

  const isSubscriptionLocked =
    user.email !== "abdulwaahab543@gmail.com" &&
    (gym.subscription_status === "suspended" ||
      (gym.subscription_ends_at && String(gym.subscription_ends_at) < todayStr));

  if (isSubscriptionLocked) {
    return (
      <div className="max-w-md mx-auto mt-16 p-6 border border-red-500/30 bg-red-500/5 rounded-xl text-center space-y-4">
        <h1 className="text-2xl font-bold text-red-500">
          Subscription Expired
        </h1>
        <p className="text-sm text-muted-foreground">
          Your software license for <strong>{gym.name}</strong> expired on{" "}
          <strong>{String(gym.subscription_ends_at)}</strong>. All your member
          records are safely stored.
        </p>
        <p className="text-sm">
          Please clear your monthly software fee to restore instant access.
        </p>
        <a
          href={`https://wa.me/923114533365?text=${encodeURIComponent(
            `Assalam-o-Alaikum, I want to renew the software subscription for ${gym.name}.`
          )}`}
          target="_blank"
          rel="noreferrer"
          className="inline-block px-5 py-2.5 bg-emerald-600 text-white rounded-lg font-medium text-sm"
        >
          Contact Support on WhatsApp
        </a>
      </div>
    );
  }

  const [curY, curM] = todayStr.split("-").map(Number);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const lastDayOfMonth = (y: number, m: number) =>
    new Date(Date.UTC(y, m, 0)).getUTCDate();

  let periodStart = "1970-01-01";
  let periodEnd = "2999-12-31";
  let periodLabel = "All Time";
  let activePeriodMode = period;

  if (from && to) {
    periodStart = from.slice(0, 10);
    periodEnd = to.slice(0, 10);
    periodLabel = `${periodStart} to ${periodEnd}`;
    activePeriodMode = "custom";
  } else if (from && !to) {
    periodStart = from.slice(0, 10);
    periodEnd = from.slice(0, 10);
    periodLabel = `On ${periodStart}`;
    activePeriodMode = "custom";
  } else if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [my, mm] = month.split("-").map(Number);
    periodStart = `${my}-${pad2(mm)}-01`;
    periodEnd = `${my}-${pad2(mm)}-${pad2(lastDayOfMonth(my, mm))}`;
    periodLabel = new Date(Date.UTC(my, mm - 1, 1)).toLocaleString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    activePeriodMode = "custom_month";
  } else if (period === "current_month") {
    periodStart = `${curY}-${pad2(curM)}-01`;
    periodEnd = `${curY}-${pad2(curM)}-${pad2(lastDayOfMonth(curY, curM))}`;
    periodLabel = new Date(Date.UTC(curY, curM - 1, 1)).toLocaleString(
      "en-US",
      {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }
    );
  } else if (period === "previous_month") {
    const prevY = curM === 1 ? curY - 1 : curY;
    const prevM = curM === 1 ? 12 : curM - 1;
    periodStart = `${prevY}-${pad2(prevM)}-01`;
    periodEnd = `${prevY}-${pad2(prevM)}-${pad2(lastDayOfMonth(prevY, prevM))}`;
    periodLabel = new Date(Date.UTC(prevY, prevM - 1, 1)).toLocaleString(
      "en-US",
      {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }
    );
  } else if (period === "this_year") {
    periodStart = `${curY}-01-01`;
    periodEnd = `${curY}-12-31`;
    periodLabel = `Year ${curY}`;
  }

  // Attendance selected date & month window
  const selectedAttDate = /^\d{4}-\d{2}-\d{2}$/.test(attDate)
    ? attDate
    : todayStr;
  const [attY, attM, attD] = selectedAttDate.split("-").map(Number);
  const attMonthDays = lastDayOfMonth(attY, attM);
  const attMonthStart = `${attY}-${pad2(attM)}-01`;
  const attMonthEnd = `${attY}-${pad2(attM)}-${pad2(attMonthDays)}`;
  const attMonthLabel = new Date(Date.UTC(attY, attM - 1, 1)).toLocaleString(
    "en-US",
    { month: "long", year: "numeric", timeZone: "UTC" }
  );
  const attPrevDate = new Date(Date.UTC(attY, attM - 1, attD - 1))
    .toISOString()
    .split("T")[0];
  const attNextDate = new Date(Date.UTC(attY, attM - 1, attD + 1))
    .toISOString()
    .split("T")[0];
  const attFirstWeekday = new Date(Date.UTC(attY, attM - 1, 1)).getUTCDay();

  // 2 days before expiry reminder window
  const twoDaysFromNow = new Date(pktNow.getTime() + 2 * 24 * 60 * 60 * 1000);
  const twoDaysStr = twoDaysFromNow.toISOString().split("T")[0];

  async function fetchMonthCheckIns() {
    const rows: Array<{ member_id: string; checked_in_date: string }> = [];
    const pageSize = 1000;
    for (let page = 0; page < 10; page++) {
      const start = page * pageSize;
      const { data, error } = await supabase
        .from("check_ins")
        .select("member_id, checked_in_date")
        .eq("gym_id", gymId)
        .gte("checked_in_date", attMonthStart)
        .lte("checked_in_date", attMonthEnd)
        .order("checked_in_date", { ascending: false })
        .range(start, start + pageSize - 1);
      if (error || !data || data.length === 0) break;
      rows.push(...data);
      if (data.length < pageSize) break;
    }
    return rows;
  }

  const [
    { data: plans },
    { data: members },
    { data: payments },
    { data: expenses },
    { data: dayCheckIns },
    { data: todayCheckInsExtra },
    monthCheckIns,
    { data: historyCheckInsData },
  ] = await Promise.all([
    supabase
      .from("plans")
      .select("id, name, plan_type, duration_days, price")
      .eq("gym_id", gymId)
      .order("price"),
    supabase
      .from("members")
      .select(
        "id, reg_no, status, trainer_shift, class_enrolled, full_name, father_husband_name, cnic, gender, phone, emergency_contact, address, plan_id, join_date, expiry_date, due_amount, plans(id, name, plan_type, duration_days, price)"
      )
      .eq("gym_id", gymId)
      .order("expiry_date", { ascending: true }),
    supabase
      .from("payments")
      .select(
        "id, paid_on, created_at, amount, notes, member_id, payment_type, trainer_shift"
      )
      .eq("gym_id", gymId)
      .gte("paid_on", periodStart)
      .lte("paid_on", periodEnd)
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(300),
    isOwner
      ? supabase
          .from("expenses")
          .select("id, title, category, amount, expense_date")
          .eq("gym_id", gymId)
          .gte("expense_date", periodStart)
          .lte("expense_date", periodEnd)
          .order("expense_date", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    supabase
      .from("check_ins")
      .select("member_id, checked_in_date, created_at")
      .eq("gym_id", gymId)
      .eq("checked_in_date", selectedAttDate),
    selectedAttDate === todayStr
      ? Promise.resolve({ data: null })
      : supabase
          .from("check_ins")
          .select("member_id, created_at")
          .eq("gym_id", gymId)
          .eq("checked_in_date", todayStr),
    fetchMonthCheckIns(),
    attMember
      ? supabase
          .from("check_ins")
          .select("checked_in_date, created_at")
          .eq("gym_id", gymId)
          .eq("member_id", attMember)
          .order("checked_in_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(120)
      : Promise.resolve({ data: [] }),
  ]);

  const toDateStr = (val: unknown, fallback = todayStr) => {
    if (!val) return fallback;
    if (val instanceof Date) return val.toISOString().slice(0, 10);
    return String(val).slice(0, 10);
  };

  const dayCheckInByMember = new Map<
    string,
    { checked_in_date: string; created_at: string | null }
  >();
  for (const c of dayCheckIns || []) {
    if (c.member_id && !dayCheckInByMember.has(c.member_id)) {
      dayCheckInByMember.set(c.member_id, {
        checked_in_date: toDateStr(c.checked_in_date, selectedAttDate),
        created_at: c.created_at ? String(c.created_at) : null,
      });
    }
  }

  const todayCheckInSource =
    selectedAttDate === todayStr ? dayCheckIns || [] : todayCheckInsExtra || [];
  const todayCheckInByMember = new Map<string, { created_at: string | null }>();
  for (const c of todayCheckInSource) {
    if (c.member_id && !todayCheckInByMember.has(c.member_id)) {
      todayCheckInByMember.set(c.member_id, {
        created_at: c.created_at ? String(c.created_at) : null,
      });
    }
  }
  const checkedInIds = new Set(todayCheckInByMember.keys());

  const monthDatesByMember = new Map<string, Set<string>>();
  const lastVisitInMonthByMember = new Map<string, string>();
  for (const row of monthCheckIns) {
    if (!row.member_id) continue;
    const dStr = toDateStr(row.checked_in_date, "");
    if (!dStr) continue;
    let set = monthDatesByMember.get(row.member_id);
    if (!set) {
      set = new Set<string>();
      monthDatesByMember.set(row.member_id, set);
    }
    set.add(dStr);
    const prev = lastVisitInMonthByMember.get(row.member_id);
    if (!prev || dStr > prev) {
      lastVisitInMonthByMember.set(row.member_id, dStr);
    }
  }

  const daysSince = (dateStr: string) => {
    if (!dateStr) return 0;
    const [ty, tm, td] = todayStr.split("-").map(Number);
    const [ey, em, ed] = dateStr.split("-").map(Number);
    return Math.max(
      0,
      Math.round(
        (Date.UTC(ty, tm - 1, td) - Date.UTC(ey, em - 1, ed)) /
          (1000 * 60 * 60 * 24)
      )
    );
  };

  const daysUntil = (dateStr: string) => {
    if (!dateStr) return 999;
    const [ty, tm, td] = todayStr.split("-").map(Number);
    const [ey, em, ed] = dateStr.split("-").map(Number);
    return Math.round(
      (Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) /
        (1000 * 60 * 60 * 24)
    );
  };

  const allMembers = members || [];
  const membersById = new Map(allMembers.map((m) => [m.id, m]));

  // Only show Gym plans (With Cardio / Without Cardio) in the active plans list
  const gymPlans = (plans || []).filter(
    (p) => p.plan_type !== "Personal Training"
  );

  const maxRegNo = allMembers.reduce((max, m) => {
    const n = Number(m.reg_no || 0);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  const nextRegNo = maxRegNo + 1;

  const isMemberInactive = (m: (typeof allMembers)[number]) => {
    const expStr = toDateStr(m.expiry_date, "");
    return m.status === "inactive" || (expStr !== "" && expStr < todayStr);
  };

  const activeMembersList = allMembers.filter((m) => !isMemberInactive(m));
  const inactiveMembersList = allMembers.filter((m) => isMemberInactive(m));

  const activeCount = activeMembersList.length;
  const inactiveCount = inactiveMembersList.length;
  const morningPtMembersCount = activeMembersList.filter(
    (m) => m.trainer_shift === "morning" && !m.class_enrolled
  ).length;
  const morningClassMembersCount = activeMembersList.filter(
    (m) => m.trainer_shift === "morning" && Boolean(m.class_enrolled)
  ).length;
  const morningMembersCount = morningPtMembersCount + morningClassMembersCount;
  const eveningMembersCount = activeMembersList.filter(
    (m) => m.trainer_shift === "evening"
  ).length;
  const newMembersInPeriod = allMembers.filter((m) => {
    const jd = toDateStr(m.join_date);
    return jd >= periodStart && jd <= periodEnd;
  }).length;
  const expiringSoonCount = activeMembersList.filter((m) => {
    const ed = toDateStr(m.expiry_date, "");
    return ed !== "" && ed <= twoDaysStr;
  }).length;

  const periodPayments = (payments || []).filter((p) => {
    const d = toDateStr(p.paid_on || p.created_at);
    return d >= periodStart && d <= periodEnd;
  });

  // Strict financial split: Gym Collections (Net Profit) vs Personal Training & Morning Class
  const gymPayments = periodPayments.filter(
    (p) => !p.payment_type || p.payment_type === "gym"
  );
  const morningPtPayments = periodPayments.filter(
    (p) => p.payment_type === "pt" && p.trainer_shift === "morning"
  );
  const morningClassPayments = periodPayments.filter(
    (p) => p.payment_type === "class"
  );
  const eveningPtPayments = periodPayments.filter(
    (p) => p.payment_type === "pt" && p.trainer_shift === "evening"
  );
  const unassignedPtPayments = periodPayments.filter(
    (p) =>
      p.payment_type === "pt" &&
      p.trainer_shift !== "morning" &&
      p.trainer_shift !== "evening"
  );

  const gymCollections = gymPayments.reduce(
    (sum, p) => sum + Number(p.amount || 0),
    0
  );
  const morningPtAmount = morningPtPayments.reduce(
    (sum, p) => sum + Number(p.amount || 0),
    0
  );
  const morningClassAmount = morningClassPayments.reduce(
    (sum, p) => sum + Number(p.amount || 0),
    0
  );
  const morningTrainingTotal = morningPtAmount + morningClassAmount;
  const eveningTrainingTotal = eveningPtPayments.reduce(
    (sum, p) => sum + Number(p.amount || 0),
    0
  );
  const unassignedPtAmount = unassignedPtPayments.reduce(
    (sum, p) => sum + Number(p.amount || 0),
    0
  );
  const totalPersonalTraining =
    morningTrainingTotal + eveningTrainingTotal + unassignedPtAmount;

  const morningPaidIds = new Set(
    [...morningPtPayments, ...morningClassPayments]
      .map((p) => p.member_id)
      .filter(Boolean)
  );
  const eveningPaidIds = new Set(
    eveningPtPayments.map((p) => p.member_id).filter(Boolean)
  );
  const ptPaidIds = new Set(
    [
      ...morningPtPayments,
      ...morningClassPayments,
      ...eveningPtPayments,
      ...unassignedPtPayments,
    ]
      .map((p) => p.member_id)
      .filter(Boolean)
  );

  const paidMemberIdsInPeriod = new Set(
    periodPayments.map((p) => p.member_id).filter(Boolean)
  );
  const periodMembersList = allMembers.filter((m) =>
    paidMemberIdsInPeriod.has(m.id)
  );

  const matchesMemberSearch = (
    m: (typeof allMembers)[number],
    rawQuery: string
  ) => {
    const clean = rawQuery.trim().toLowerCase();
    if (!clean) return true;
    const regQuery = clean.startsWith("#") ? clean.slice(1) : clean;
    const regStr = m.reg_no ? String(m.reg_no) : "";
    return (
      (m.full_name || "").toLowerCase().includes(clean) ||
      (m.phone || "").toLowerCase().includes(clean) ||
      (m.cnic || "").toLowerCase().includes(clean) ||
      (regStr !== "" && regStr === regQuery) ||
      (regStr !== "" && regStr.includes(regQuery))
    );
  };

  // Attendance register pool (all active members + anyone checked in on selectedAttDate)
  const attendancePool = allMembers
    .filter((m) => !isMemberInactive(m) || dayCheckInByMember.has(m.id))
    .sort((a, b) => {
      const ra = Number(a.reg_no || 0);
      const rb = Number(b.reg_no || 0);
      if (ra > 0 && rb > 0) return ra - rb;
      if (ra > 0) return -1;
      if (rb > 0) return 1;
      return (a.full_name || "").localeCompare(b.full_name || "");
    });
  const attPresentCount = attendancePool.filter((m) =>
    dayCheckInByMember.has(m.id)
  ).length;
  const attAbsentCount = Math.max(0, attendancePool.length - attPresentCount);
  const attRate =
    attendancePool.length > 0
      ? Math.round((attPresentCount / attendancePool.length) * 100)
      : 0;
  const filteredAttendanceMembers = attendancePool.filter((m) => {
    if (!matchesMemberSearch(m, attQ)) return false;
    const isPresent = dayCheckInByMember.has(m.id);
    if (attFilter === "present") return isPresent;
    if (attFilter === "absent") return !isPresent;
    return true;
  });

  const historyMember = attMember ? membersById.get(attMember) : undefined;
  const historyMonthDates = historyMember
    ? monthDatesByMember.get(historyMember.id) || new Set<string>()
    : new Set<string>();
  const seenHistoryDates = new Set<string>();
  const uniqueHistoryRows = (historyCheckInsData || [])
    .map((r) => ({
      checked_in_date: toDateStr(r.checked_in_date, ""),
      created_at: r.created_at ? String(r.created_at) : null,
    }))
    .filter((r) => {
      if (!r.checked_in_date || seenHistoryDates.has(r.checked_in_date)) {
        return false;
      }
      seenHistoryDates.add(r.checked_in_date);
      return true;
    });

  const filteredInvoices = periodPayments.filter((p) => {
    if (filter === "morning") {
      const isMorningPtOrClass =
        p.payment_type === "class" ||
        (p.payment_type === "pt" && p.trainer_shift === "morning");
      if (!isMorningPtOrClass) return false;
    } else if (filter === "evening") {
      const isEveningPt =
        p.payment_type === "pt" && p.trainer_shift === "evening";
      if (!isEveningPt) return false;
    } else if (filter === "pt") {
      const isAnyPtOrClass =
        p.payment_type === "pt" || p.payment_type === "class";
      if (!isAnyPtOrClass) return false;
    }

    if (!invQ.trim()) return true;
    const queryLower = invQ.trim().toLowerCase();
    const regQuery = queryLower.startsWith("#")
      ? queryLower.slice(1)
      : queryLower;
    const invoiceNo = `inv-${String(p.id).slice(0, 6).toLowerCase()}`;
    const memberData = p.member_id ? membersById.get(p.member_id) : undefined;
    const mName = String(memberData?.full_name || "").toLowerCase();
    const mPhone = String(memberData?.phone || "").toLowerCase();
    const mReg = memberData?.reg_no ? String(memberData.reg_no) : "";
    const notesStr = String(p.notes || "").toLowerCase();
    return (
      invoiceNo.includes(queryLower) ||
      mName.includes(queryLower) ||
      mPhone.includes(queryLower) ||
      (mReg !== "" && mReg === regQuery) ||
      notesStr.includes(queryLower)
    );
  });

  const periodExpenses = (expenses || []).filter((e) => {
    const d = toDateStr(e.expense_date);
    return d >= periodStart && d <= periodEnd;
  });

  const totalDues = allMembers.reduce(
    (sum, m) => sum + Number(m.due_amount || 0),
    0
  );
  const totalExpenses = periodExpenses.reduce(
    (sum, e) => sum + Number(e.amount || 0),
    0
  );
  // PT and Class money are strictly excluded from Net Profit
  const netProfit = gymCollections - totalExpenses;
  const totalBilled = gymCollections + totalDues;
  const collectionRate =
    totalBilled > 0 ? Math.round((gymCollections / totalBilled) * 100) : 100;

  const hasCustomDateFilter = Boolean(
    (from && from.trim()) || (month && /^\d{4}-\d{2}$/.test(month))
  );

  const filteredMembers = allMembers.filter((m) => {
    if (!matchesMemberSearch(m, q)) return false;
    if (filter === "paid_period") {
      return paidMemberIdsInPeriod.has(m.id);
    }
    if (filter === "joined_period") {
      const jd = toDateStr(m.join_date);
      return jd >= periodStart && jd <= periodEnd;
    }
    if (filter === "expiring") {
      const ed = toDateStr(m.expiry_date, "");
      return (
        m.status !== "inactive" && ed !== "" && ed >= todayStr && ed <= twoDaysStr
      );
    }
    if (filter === "dues") return Number(m.due_amount || 0) > 0;
    if (filter === "morning") {
      return (
        (!isMemberInactive(m) && m.trainer_shift === "morning") ||
        morningPaidIds.has(m.id)
      );
    }
    if (filter === "evening") {
      return (
        (!isMemberInactive(m) && m.trainer_shift === "evening") ||
        eveningPaidIds.has(m.id)
      );
    }
    if (filter === "pt") {
      const planData = Array.isArray(m.plans) ? m.plans[0] : m.plans;
      return (
        (!isMemberInactive(m) &&
          (m.trainer_shift === "morning" ||
            m.trainer_shift === "evening" ||
            planData?.plan_type === "Personal Training")) ||
        ptPaidIds.has(m.id)
      );
    }

    if (hasCustomDateFilter) {
      return !isMemberInactive(m) || paidMemberIdsInPeriod.has(m.id);
    }
    return !isMemberInactive(m);
  });

  const filteredInactiveMembers = inactiveMembersList.filter((m) =>
    matchesMemberSearch(m, inactQ)
  );

  const buildFilterHref = (overrides: Record<string, string> = {}) => {
    const params = new URLSearchParams();
    const merged: Record<string, string> = {
      period,
      filter,
      q,
      invQ,
      inactQ,
      month,
      from,
      to,
      attDate: selectedAttDate === todayStr ? "" : selectedAttDate,
      attFilter: attFilter === "all" ? "" : attFilter,
      attQ,
      attMember,
      ...overrides,
    };
    Object.entries(merged).forEach(([k, v]) => {
      if (v && v.trim() !== "") params.set(k, v);
    });
    const qs = params.toString();
    return qs ? `/protected?${qs}` : "/protected";
  };

  async function updateGymDetails(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const newName = (formData.get("name") as string) || "";
    const newPhone = (formData.get("phone") as string) || "";
    const newAddress = (formData.get("address") as string) || "";
    const newManagerEmail = ((formData.get("manager_email") as string) || "")
      .trim()
      .toLowerCase();
    const newPaymentAccounts = (
      (formData.get("payment_accounts") as string) || ""
    ).trim();

    const { error: updateError } = await supabase
      .from("gyms")
      .update({
        name: newName.trim(),
        phone: newPhone.trim(),
        address: newAddress.trim(),
        manager_email: newManagerEmail || null,
        payment_accounts: newPaymentAccounts || null,
      })
      .eq("id", targetGymId);

    if (updateError) {
      redirect(`/protected?error=${encodeURIComponent(updateError.message)}`);
    }

    revalidatePath("/protected");
    redirect("/protected");
  }

  async function toggleBiometric(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const currentVal = formData.get("biometric_enabled") === "true";
    await supabase
      .from("gyms")
      .update({ biometric_enabled: !currentVal })
      .eq("id", targetGymId);
    revalidatePath("/protected");
  }

  async function addPlan(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const rawType = (
      (formData.get("plan_type") as string) || "With Cardio"
    ).trim();
    const allowedTypes = new Set(PLAN_TYPES.map((t) => t.value));
    const planType = allowedTypes.has(rawType) ? rawType : "With Cardio";

    const { error: planError } = await supabase.from("plans").insert({
      gym_id: targetGymId,
      name: ((formData.get("name") as string) || "").trim(),
      plan_type: planType,
      duration_days: Math.max(1, Number(formData.get("duration_days") || 30)),
      price: Math.max(0, Number(formData.get("price") || 0)),
    });
    if (planError) {
      redirect(`/protected?error=${encodeURIComponent(planError.message)}`);
    }
    revalidatePath("/protected");
  }

  async function deletePlan(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const planId = formData.get("plan_id") as string;

    await supabase
      .from("members")
      .update({ plan_id: null })
      .eq("plan_id", planId);
    const { error: delPlanError } = await supabase
      .from("plans")
      .delete()
      .eq("id", planId);

    if (delPlanError) {
      redirect(`/protected?error=${encodeURIComponent(delPlanError.message)}`);
    }
    revalidatePath("/protected");
  }

  async function addMember(formData: FormData) {
    "use server";
    let redirectUrl: string | null = null;

    try {
      const supabase = await createClient();
      const targetGymId = formData.get("gym_id") as string;
      const planId = (formData.get("plan_id") as string) || null;
      const accountStatus =
        ((formData.get("account_status") as string) || "active") === "inactive"
          ? "inactive"
          : "active";
      const training = parseTrainingOption(
        formData.get("training_option") as string
      );
      const rawRegNo = (formData.get("reg_no") as string) || "";
      const fullName = ((formData.get("full_name") as string) || "").trim();
      const fatherHusbandName = (
        (formData.get("father_husband_name") as string) || ""
      ).trim();
      const cnic = ((formData.get("cnic") as string) || "").trim();
      const gender = ((formData.get("gender") as string) || "Male").trim();
      const emergencyContact = (
        (formData.get("emergency_contact") as string) || ""
      ).trim();
      const address = ((formData.get("address") as string) || "").trim();
      const rawJoinDate = (formData.get("join_date") as string) || "";
      const rawExpiryDate = (formData.get("expiry_date") as string) || "";
      const rawAdmissionFee = (formData.get("admission_fee") as string) || "";
      const rawFeePaid = (formData.get("fee_paid") as string) || "";
      const rawPtFee = (formData.get("pt_fee") as string) || "";
      const rawClassFee = (formData.get("class_fee") as string) || "";
      const rawDueAmount = (formData.get("due_amount") as string) || "";
      const countryCode = (formData.get("country_code") as string) || "92";
      const rawPhone = (formData.get("phone") as string) || "";
      const formattedPhone = formatInternationalPhone(rawPhone, countryCode);

      const regFeeParsed = parseOptionalAmount(rawAdmissionFee);
      const ptFeeParsed = parseOptionalAmount(rawPtFee);
      const classFeeParsed = parseOptionalAmount(rawClassFee);

      if (regFeeParsed.invalid || ptFeeParsed.invalid || classFeeParsed.invalid) {
        redirect(
          `/protected?error=${encodeURIComponent(
            "Registration Fee, PT Fee, and Class Fee must be valid positive numbers, or blank / Nil."
          )}`
        );
      }

      // 1. Validate / auto-generate Registration Number (highest existing + 1 per branch)
      let regNo: number;
      if (rawRegNo.trim() !== "") {
        const parsed = parseOptionalPositiveInt(rawRegNo);
        if (!parsed) {
          redirect(
            `/protected?error=${encodeURIComponent(
              "Registration Number must be a positive whole number (e.g. 1, 42, 518), or leave it blank for auto-number."
            )}`
          );
        }
        regNo = parsed;
      } else {
        const { data: latestReg } = await supabase
          .from("members")
          .select("reg_no")
          .eq("gym_id", targetGymId)
          .not("reg_no", "is", null)
          .order("reg_no", { ascending: false })
          .limit(1)
          .maybeSingle();

        regNo = Number(latestReg?.reg_no || 0) + 1;
      }

      // 2. Load selected Gym plan defaults (With Cardio / Without Cardio)
      let days = 30;
      let planPrice = 0;
      let planName = "";
      let planType = "";

      if (planId) {
        const { data: selectedPlan } = await supabase
          .from("plans")
          .select("name, plan_type, duration_days, price")
          .eq("id", planId)
          .maybeSingle();

        if (selectedPlan) {
          days = Number(selectedPlan.duration_days || 30);
          planPrice = Number(selectedPlan.price || 0);
          planName = selectedPlan.name || "";
          planType = selectedPlan.plan_type || "";
        }
      }

      const isOldPtPlan = planType === "Personal Training";

      // 3. Calculate separate Gym, PT, and Morning Class amounts (allows typing "Nil")
      let gymPaidTotal = 0;
      let ptPaidTotal = 0;
      let classPaidTotal = 0;
      let regFeePaid = 0;
      let dueAmount = 0;

      if (accountStatus === "inactive") {
        // Historical old members do NOT create any invoice or auto-add dues
        dueAmount =
          rawDueAmount.trim() !== "" ? Math.max(0, Number(rawDueAmount)) : 0;
      } else {
        regFeePaid = regFeeParsed.value;
        const planPaid =
          rawFeePaid.trim() !== "" ? Math.max(0, Number(rawFeePaid)) : planPrice;

        if (isOldPtPlan) {
          ptPaidTotal = planPaid;
          gymPaidTotal = regFeePaid;
        } else {
          gymPaidTotal = planPaid + regFeePaid;
          ptPaidTotal = training.mode === "pt" ? ptFeeParsed.value : 0;
        }

        classPaidTotal = training.mode === "class" ? classFeeParsed.value : 0;

        dueAmount =
          rawDueAmount.trim() !== ""
            ? Math.max(0, Number(rawDueAmount))
            : Math.max(0, planPrice - planPaid);

        if (
          !planId &&
          gymPaidTotal === 0 &&
          ptPaidTotal === 0 &&
          classPaidTotal === 0 &&
          dueAmount === 0
        ) {
          redirectUrl = `/protected?error=${encodeURIComponent(
            "Please select a Gym Plan or enter a Fee / Due amount for Active members. For old members with no current payment, switch Account Status to Inactive (Old Member)."
          )}`;
        }
      }

      if (!redirectUrl) {
        const joinDateStr =
          rawJoinDate.trim() !== ""
            ? rawJoinDate.trim().slice(0, 10)
            : new Date(Date.now() + 5 * 60 * 60 * 1000)
                .toISOString()
                .split("T")[0];

        let expiryDateStr: string;
        if (rawExpiryDate.trim() !== "") {
          expiryDateStr = rawExpiryDate.trim().slice(0, 10);
        } else {
          const [jy, jm, jd] = joinDateStr.split("-").map(Number);
          expiryDateStr = new Date(Date.UTC(jy, jm - 1, jd + days))
            .toISOString()
            .split("T")[0];
        }

        // For active members, only mark trainer_shift/class_enrolled when a fee > 0 was entered
        const finalShift: string | null =
          accountStatus === "inactive"
            ? training.shift || null
            : ptPaidTotal > 0
            ? training.shift || "morning"
            : classPaidTotal > 0
            ? "morning"
            : null;
        const finalClassEnrolled =
          accountStatus === "inactive"
            ? training.classEnrolled
            : classPaidTotal > 0;

        const { data: insertedMembers, error: memberError } = await supabase
          .from("members")
          .insert({
            gym_id: targetGymId,
            reg_no: regNo,
            plan_id: planId,
            trainer_shift: finalShift,
            class_enrolled: finalClassEnrolled,
            full_name: fullName,
            father_husband_name: fatherHusbandName || null,
            cnic: cnic || null,
            gender: gender || null,
            phone: formattedPhone ? `+${formattedPhone}` : rawPhone,
            emergency_contact: emergencyContact || null,
            address: address || null,
            join_date: joinDateStr,
            expiry_date: expiryDateStr,
            due_amount: dueAmount,
            status: accountStatus,
          })
          .select("id");

        if (memberError) {
          const friendlyMsg =
            memberError.code === "23505"
              ? `Registration Number #${regNo} is already used in this branch. Choose another number or leave it blank for auto-number.`
              : memberError.message;
          redirectUrl = `/protected?error=${encodeURIComponent(friendlyMsg)}`;
        } else {
          const newMemberId = insertedMembers?.[0]?.id;
          if (accountStatus === "active" && newMemberId) {
            const dueLabel =
              dueAmount > 0 ? ` (Due: Rs. ${dueAmount.toLocaleString()})` : "";
            const regTag =
              regFeePaid > 0
                ? `Reg: Rs. ${regFeePaid.toLocaleString()}`
                : "Reg: Nil";
            const trainingTag =
              training.mode === "pt"
                ? ptPaidTotal > 0
                  ? `PT: ${
                      training.shift === "morning" ? "Morning" : "Evening"
                    } (sep.)`
                  : "PT: Nil"
                : training.mode === "class"
                ? classPaidTotal > 0
                  ? "Class: Morning (sep.)"
                  : "Class: Nil"
                : "PT: N/A";

            const paymentRows: Array<{
              gym_id: string;
              member_id: string;
              amount: number;
              paid_on: string;
              payment_method: string;
              payment_type: string;
              trainer_shift: string | null;
              notes: string;
            }> = [];

            if (gymPaidTotal > 0) {
              const baseLabel =
                !isOldPtPlan && planName
                  ? `${planName}${planType ? ` (${planType})` : ""}`
                  : "Gym Fee";
              paymentRows.push({
                gym_id: targetGymId,
                member_id: newMemberId,
                amount: gymPaidTotal,
                paid_on: joinDateStr,
                payment_method: "cash",
                payment_type: "gym",
                trainer_shift: finalShift,
                notes: `${baseLabel} • ${regTag} • ${trainingTag}${dueLabel}`,
              });
            }

            if (ptPaidTotal > 0) {
              const shiftLabel =
                training.shift === "evening"
                  ? "Evening Trainer"
                  : "Morning Trainer";
              const attachDue = gymPaidTotal === 0 ? dueLabel : "";
              paymentRows.push({
                gym_id: targetGymId,
                member_id: newMemberId,
                amount: ptPaidTotal,
                paid_on: joinDateStr,
                payment_method: "cash",
                payment_type: "pt",
                trainer_shift: training.shift || "morning",
                notes: `Personal Training (${shiftLabel})${attachDue}`,
              });
            }

            if (classPaidTotal > 0) {
              const attachDue =
                gymPaidTotal === 0 && ptPaidTotal === 0 ? dueLabel : "";
              paymentRows.push({
                gym_id: targetGymId,
                member_id: newMemberId,
                amount: classPaidTotal,
                paid_on: joinDateStr,
                payment_method: "cash",
                payment_type: "class",
                trainer_shift: "morning",
                notes: `Morning Class (Morning Trainer)${attachDue}`,
              });
            }

            if (paymentRows.length > 0) {
              const { error: payError } = await supabase
                .from("payments")
                .insert(paymentRows);
              if (payError) {
                redirectUrl = `/protected?error=${encodeURIComponent(
                  payError.message
                )}`;
              }
            }
          }

          if (!redirectUrl && accountStatus === "active" && formattedPhone) {
            redirectUrl = `/protected?welcomeName=${encodeURIComponent(
              fullName
            )}&welcomePhone=${encodeURIComponent(
              formattedPhone
            )}&welcomeJoin=${encodeURIComponent(
              joinDateStr
            )}&welcomeExpiry=${encodeURIComponent(
              expiryDateStr
            )}&welcomeReg=${encodeURIComponent(String(regNo))}`;
          }
        }
      }
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "digest" in err &&
        String((err as { digest?: unknown }).digest || "").startsWith(
          "NEXT_REDIRECT"
        )
      ) {
        throw err;
      }
      const msg =
        err instanceof Error ? err.message : "Failed to register member";
      redirectUrl = `/protected?error=${encodeURIComponent(msg)}`;
    }

    revalidatePath("/protected");
    if (redirectUrl) {
      redirect(redirectUrl);
    }
  }

  async function activateMember(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const memberId = formData.get("member_id") as string;
    const planId = (formData.get("plan_id") as string) || null;
    const training = parseTrainingOption(
      formData.get("training_option") as string
    );
    const rawStartDate = (formData.get("start_date") as string) || "";
    const rawDuration = (formData.get("duration_days") as string) || "";
    const rawPlanFee = (formData.get("plan_fee_paid") as string) || "";
    const rawPtFee = (formData.get("pt_fee") as string) || "";
    const rawClassFee = (formData.get("class_fee") as string) || "";
    const rawRegFee = (formData.get("reg_fee") as string) || "";
    const rawNewDue = (formData.get("new_due_amount") as string) || "";
    const returnTo = safeReturnTo(
      (formData.get("return_to") as string) || "/protected"
    );

    const regFeeParsed = parseOptionalAmount(rawRegFee);
    const ptFeeParsed = parseOptionalAmount(rawPtFee);
    const classFeeParsed = parseOptionalAmount(rawClassFee);

    if (regFeeParsed.invalid || ptFeeParsed.invalid || classFeeParsed.invalid) {
      redirect(
        `/protected?error=${encodeURIComponent(
          "Registration Fee, PT Fee, and Class Fee must be valid positive numbers, or blank / Nil."
        )}`
      );
    }

    const fallbackToday = new Date(Date.now() + 5 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];
    const startDateStr =
      rawStartDate.trim() !== ""
        ? rawStartDate.trim().slice(0, 10)
        : fallbackToday;

    let planDays = 30;
    let planPrice = 0;
    let planName = "";
    let planType = "";

    if (planId) {
      const { data: selectedPlan } = await supabase
        .from("plans")
        .select("name, plan_type, duration_days, price")
        .eq("id", planId)
        .maybeSingle();

      if (selectedPlan) {
        planDays = Number(selectedPlan.duration_days || 30);
        planPrice = Number(selectedPlan.price || 0);
        planName = selectedPlan.name || "";
        planType = selectedPlan.plan_type || "";
      }
    }

    const isOldPtPlan = planType === "Personal Training";
    const regFeePaid = regFeeParsed.value;
    const planPaid =
      rawPlanFee.trim() !== "" ? Math.max(0, Number(rawPlanFee)) : planPrice;

    let gymPaidTotal = 0;
    let ptPaidTotal = 0;
    const classPaidTotal =
      training.mode === "class" ? classFeeParsed.value : 0;

    if (isOldPtPlan) {
      ptPaidTotal = planPaid;
      gymPaidTotal = regFeePaid;
    } else {
      gymPaidTotal = planPaid + regFeePaid;
      ptPaidTotal = training.mode === "pt" ? ptFeeParsed.value : 0;
    }

    const finalShift: string | null =
      ptPaidTotal > 0
        ? training.shift || "morning"
        : classPaidTotal > 0
        ? "morning"
        : null;
    const finalClassEnrolled = classPaidTotal > 0;

    const days =
      rawDuration.trim() !== "" ? Math.max(1, Number(rawDuration)) : planDays;

    const [sy, sm, sd] = startDateStr.split("-").map(Number);
    const newExpiryStr = new Date(Date.UTC(sy, sm - 1, sd + days))
      .toISOString()
      .split("T")[0];

    const newDue =
      rawNewDue.trim() !== "" ? Math.max(0, Number(rawNewDue)) : 0;

    const { data: currentMember } = await supabase
      .from("members")
      .select("due_amount")
      .eq("id", memberId)
      .maybeSingle();

    const updatedDue = Number(currentMember?.due_amount || 0) + newDue;

    const { error: updateError } = await supabase
      .from("members")
      .update({
        plan_id: planId,
        trainer_shift: finalShift,
        class_enrolled: finalClassEnrolled,
        status: "active",
        expiry_date: newExpiryStr,
        due_amount: updatedDue,
      })
      .eq("id", memberId);

    if (updateError) {
      redirect(`/protected?error=${encodeURIComponent(updateError.message)}`);
    }

    const dueLabel =
      newDue > 0 ? ` (New Due: Rs. ${newDue.toLocaleString()})` : "";
    const regTag =
      regFeePaid > 0 ? `Reg: Rs. ${regFeePaid.toLocaleString()}` : "Reg: Nil";
    const trainingTag =
      training.mode === "pt"
        ? ptPaidTotal > 0
          ? `PT: ${
              training.shift === "morning" ? "Morning" : "Evening"
            } (sep.)`
          : "PT: Nil"
        : training.mode === "class"
        ? classPaidTotal > 0
          ? "Class: Morning (sep.)"
          : "Class: Nil"
        : "PT: N/A";

    const paymentRows: Array<{
      gym_id: string;
      member_id: string;
      amount: number;
      paid_on: string;
      payment_method: string;
      payment_type: string;
      trainer_shift: string | null;
      notes: string;
    }> = [];

    if (gymPaidTotal > 0) {
      const baseLabel =
        !isOldPtPlan && planName
          ? `Reactivated: ${planName}${planType ? ` (${planType})` : ""}`
          : "Reactivated Gym Fee";
      paymentRows.push({
        gym_id: targetGymId,
        member_id: memberId,
        amount: gymPaidTotal,
        paid_on: startDateStr,
        payment_method: "cash",
        payment_type: "gym",
        trainer_shift: finalShift,
        notes: `${baseLabel} • ${regTag} • ${trainingTag}${dueLabel}`,
      });
    }

    if (ptPaidTotal > 0) {
      const shiftLabel =
        training.shift === "evening" ? "Evening Trainer" : "Morning Trainer";
      const attachDue = gymPaidTotal === 0 ? dueLabel : "";
      paymentRows.push({
        gym_id: targetGymId,
        member_id: memberId,
        amount: ptPaidTotal,
        paid_on: startDateStr,
        payment_method: "cash",
        payment_type: "pt",
        trainer_shift: training.shift || "morning",
        notes: `Reactivated PT (${shiftLabel})${attachDue}`,
      });
    }

    if (classPaidTotal > 0) {
      const attachDue =
        gymPaidTotal === 0 && ptPaidTotal === 0 ? dueLabel : "";
      paymentRows.push({
        gym_id: targetGymId,
        member_id: memberId,
        amount: classPaidTotal,
        paid_on: startDateStr,
        payment_method: "cash",
        payment_type: "class",
        trainer_shift: "morning",
        notes: `Reactivated Morning Class (Morning Trainer)${attachDue}`,
      });
    }

    if (paymentRows.length > 0) {
      const { error: payError } = await supabase
        .from("payments")
        .insert(paymentRows);
      if (payError) {
        redirect(`/protected?error=${encodeURIComponent(payError.message)}`);
      }
    }

    revalidatePath("/protected");
    redirect(returnTo);
  }

  async function clearDue(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const memberId = formData.get("member_id") as string;
    const dueAmount = Number(formData.get("due_amount") || 0);
    const paidDateStr = new Date(Date.now() + 5 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];

    if (dueAmount <= 0) return;

    const { data: memberRow } = await supabase
      .from("members")
      .select("trainer_shift, plans(plan_type)")
      .eq("id", memberId)
      .maybeSingle();

    const planInfo = memberRow?.plans
      ? Array.isArray(memberRow.plans)
        ? memberRow.plans[0]
        : memberRow.plans
      : null;
    const isOldPtDue = planInfo?.plan_type === "Personal Training";
    const shiftVal = normalizeShift(memberRow?.trainer_shift);

    await Promise.all([
      supabase.from("members").update({ due_amount: 0 }).eq("id", memberId),
      supabase.from("payments").insert({
        gym_id: targetGymId,
        member_id: memberId,
        amount: dueAmount,
        paid_on: paidDateStr,
        payment_method: "cash",
        payment_type: isOldPtDue ? "pt" : "gym",
        trainer_shift: isOldPtDue ? shiftVal || "morning" : shiftVal || null,
        notes: isOldPtDue
          ? `Pending PT dues cleared${shiftVal ? ` (${shiftVal})` : ""}`
          : "Pending dues cleared",
      }),
    ]);

    revalidatePath("/protected");
  }

  async function addExpense(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const rawExpenseDate = (formData.get("expense_date") as string) || "";
    const fallbackToday = new Date(Date.now() + 5 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];

    const { error: expError } = await supabase.from("expenses").insert({
      gym_id: targetGymId,
      title: formData.get("title") as string,
      category: formData.get("category") as string,
      amount: Number(formData.get("amount")),
      expense_date:
        rawExpenseDate.trim() !== ""
          ? rawExpenseDate.trim().slice(0, 10)
          : fallbackToday,
    });

    if (expError) {
      redirect(`/protected?error=${encodeURIComponent(expError.message)}`);
    }

    revalidatePath("/protected");
  }

  async function deleteExpense(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const expenseId = formData.get("expense_id") as string;
    await supabase.from("expenses").delete().eq("id", expenseId);
    revalidatePath("/protected");
  }

  async function updateMember(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const memberId = formData.get("member_id") as string;
    const planId = (formData.get("plan_id") as string) || null;
    const rawRegNo = (formData.get("reg_no") as string) || "";
    const newStatus =
      ((formData.get("status") as string) || "active") === "inactive"
        ? "inactive"
        : "active";
    const training = parseTrainingOption(
      formData.get("training_option") as string
    );
    const returnTo = safeReturnTo(
      (formData.get("return_to") as string) || "/protected"
    );

    let regNoValue: number | null = null;
    if (rawRegNo.trim() !== "") {
      const parsed = parseOptionalPositiveInt(rawRegNo);
      if (!parsed) {
        redirect(
          `/protected?error=${encodeURIComponent(
            "Registration Number must be a positive whole number."
          )}`
        );
      }
      regNoValue = parsed;
    }

    const { error: updateError } = await supabase
      .from("members")
      .update({
        reg_no: regNoValue,
        status: newStatus,
        trainer_shift: training.shift || null,
        class_enrolled: training.classEnrolled,
        full_name: formData.get("full_name") as string,
        father_husband_name:
          ((formData.get("father_husband_name") as string) || "").trim() ||
          null,
        cnic: ((formData.get("cnic") as string) || "").trim() || null,
        gender: ((formData.get("gender") as string) || "").trim() || null,
        phone: formData.get("phone") as string,
        emergency_contact:
          ((formData.get("emergency_contact") as string) || "").trim() || null,
        address: ((formData.get("address") as string) || "").trim() || null,
        plan_id: planId,
        expiry_date: formData.get("expiry_date") as string,
        due_amount: Number(formData.get("due_amount") || 0),
      })
      .eq("id", memberId);

    if (updateError) {
      const friendlyMsg =
        updateError.code === "23505"
          ? `Registration Number #${regNoValue} is already used in this branch.`
          : updateError.message;
      redirect(`/protected?error=${encodeURIComponent(friendlyMsg)}`);
    }

    revalidatePath("/protected");
    redirect(returnTo);
  }

  async function deleteMember(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const memberId = formData.get("member_id") as string;

    const { error: deleteError } = await supabase
      .from("members")
      .delete()
      .eq("id", memberId);

    if (deleteError) {
      redirect(`/protected?error=${encodeURIComponent(deleteError.message)}`);
    }

    revalidatePath("/protected");
  }

  async function renewMember(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const memberId = formData.get("member_id") as string;
    const currentExpiry = formData.get("current_expiry") as string;
    const daysToAdd = Number(formData.get("days") || 30);
    const amount = Number(formData.get("amount") || 0);
    const planType = (formData.get("plan_type") as string) || "";
    const trainerShift = normalizeShift(
      formData.get("trainer_shift") as string
    );
    const isOldPtPlan = planType === "Personal Training";

    const today = new Date(Date.now() + 5 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];
    const baseStr = currentExpiry > today ? currentExpiry : today;
    const [by, bm, bd] = baseStr.split("-").map(Number);
    const newExpiryStr = new Date(Date.UTC(by, bm - 1, bd + daysToAdd))
      .toISOString()
      .split("T")[0];

    const { error: updateError } = await supabase
      .from("members")
      .update({ expiry_date: newExpiryStr, status: "active" })
      .eq("id", memberId);

    if (updateError) {
      redirect(`/protected?error=${encodeURIComponent(updateError.message)}`);
    }

    if (amount > 0) {
      await supabase.from("payments").insert({
        gym_id: targetGymId,
        member_id: memberId,
        amount,
        paid_on: today,
        payment_method: "cash",
        payment_type: isOldPtPlan ? "pt" : "gym",
        trainer_shift: isOldPtPlan
          ? trainerShift || "morning"
          : trainerShift || null,
        notes: isOldPtPlan
          ? `PT Renewal (+${daysToAdd}d)${
              trainerShift ? ` (${trainerShift})` : ""
            }`
          : `Renewal (+${daysToAdd}d) • Reg: Nil`,
      });
    }

    revalidatePath("/protected");
  }

  async function checkInMember(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const memberId = formData.get("member_id") as string;
    const fullName = (formData.get("full_name") as string) || "Member";
    const expiryDate = (formData.get("expiry_date") as string) || "";
    const memberStatus = (formData.get("member_status") as string) || "active";
    const dueAmount = Number(formData.get("due_amount") || 0);
    const rawDate = (formData.get("check_in_date") as string) || "";
    const hash = (formData.get("hash") as string) || "";
    const returnTo = safeReturnTo(
      (formData.get("return_to") as string) || "/protected"
    );

    const today = new Date(Date.now() + 5 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];
    const checkInDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;

    if (
      memberStatus === "inactive" ||
      (expiryDate !== "" && expiryDate < checkInDate)
    ) {
      redirect(
        withNotice(
          returnTo,
          {
            gateStatus: "denied",
            gateMsg: `ACCESS DENIED — ${fullName}'s membership is inactive/expired (${
              expiryDate || "no expiry"
            }). Activate or renew before entry.`,
          },
          hash
        )
      );
    }

    const { data: existing } = await supabase
      .from("check_ins")
      .select("member_id")
      .eq("gym_id", targetGymId)
      .eq("member_id", memberId)
      .eq("checked_in_date", checkInDate)
      .limit(1)
      .maybeSingle();

    if (existing) {
      redirect(
        withNotice(
          returnTo,
          {
            gateStatus: "granted",
            gateMsg: `${fullName} is already marked Present on ${checkInDate}.`,
          },
          hash
        )
      );
    }

    const { error: checkInError } = await supabase.from("check_ins").insert({
      gym_id: targetGymId,
      member_id: memberId,
      checked_in_date: checkInDate,
    });

    if (checkInError && checkInError.code !== "23505") {
      redirect(withNotice(returnTo, { error: checkInError.message }, hash));
    }

    const msg =
      dueAmount > 0
        ? `ACCESS GRANTED — ${fullName} marked Present on ${checkInDate} (Reminder: Rs. ${dueAmount.toLocaleString()} due pending).`
        : `ACCESS GRANTED — ${fullName} marked Present on ${checkInDate} (Valid until ${
            expiryDate || "—"
          }).`;

    revalidatePath("/protected");
    redirect(
      withNotice(returnTo, { gateStatus: "granted", gateMsg: msg }, hash)
    );
  }

  async function checkInByRegNo(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const rawRegNo = (formData.get("reg_no") as string) || "";
    const rawDate = (formData.get("check_in_date") as string) || "";
    const returnTo = safeReturnTo(
      (formData.get("return_to") as string) || "/protected"
    );

    const today = new Date(Date.now() + 5 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];
    const checkInDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;

    const parsedReg = parseOptionalPositiveInt(rawRegNo);
    if (!parsedReg) {
      redirect(
        withNotice(
          returnTo,
          {
            gateStatus: "denied",
            gateMsg: "Enter a valid Registration # (e.g. 42) to mark attendance.",
          },
          "attendance"
        )
      );
    }

    const { data: memberRow, error: lookupError } = await supabase
      .from("members")
      .select("id, reg_no, full_name, status, expiry_date, due_amount")
      .eq("gym_id", targetGymId)
      .eq("reg_no", parsedReg)
      .maybeSingle();

    if (lookupError) {
      redirect(
        withNotice(returnTo, { error: lookupError.message }, "attendance")
      );
    }

    if (!memberRow) {
      redirect(
        withNotice(
          returnTo,
          {
            gateStatus: "denied",
            gateMsg: `No member found with Registration #${parsedReg} in this branch.`,
          },
          "attendance"
        )
      );
    }

    const expStr = memberRow.expiry_date
      ? String(memberRow.expiry_date).slice(0, 10)
      : "";
    if (
      memberRow.status === "inactive" ||
      (expStr !== "" && expStr < checkInDate)
    ) {
      redirect(
        withNotice(
          returnTo,
          {
            gateStatus: "denied",
            gateMsg: `ACCESS DENIED — #${memberRow.reg_no} ${
              memberRow.full_name
            } is inactive/expired (${
              expStr || "no expiry"
            }). Activate or renew before entry.`,
          },
          "attendance"
        )
      );
    }

    const { data: existing } = await supabase
      .from("check_ins")
      .select("member_id")
      .eq("gym_id", targetGymId)
      .eq("member_id", memberRow.id)
      .eq("checked_in_date", checkInDate)
      .limit(1)
      .maybeSingle();

    if (existing) {
      redirect(
        withNotice(
          returnTo,
          {
            gateStatus: "granted",
            gateMsg: `#${memberRow.reg_no} ${memberRow.full_name} is already marked Present on ${checkInDate}.`,
          },
          "attendance"
        )
      );
    }

    const { error: insertError } = await supabase.from("check_ins").insert({
      gym_id: targetGymId,
      member_id: memberRow.id,
      checked_in_date: checkInDate,
    });

    if (insertError && insertError.code !== "23505") {
      redirect(
        withNotice(returnTo, { error: insertError.message }, "attendance")
      );
    }

    const dueAmt = Number(memberRow.due_amount || 0);
    const msg =
      dueAmt > 0
        ? `PRESENT — #${memberRow.reg_no} ${
            memberRow.full_name
          } marked on ${checkInDate} (Reminder: Rs. ${dueAmt.toLocaleString()} due pending).`
        : `PRESENT — #${memberRow.reg_no} ${
            memberRow.full_name
          } marked on ${checkInDate} (Valid until ${expStr || "—"}).`;

    revalidatePath("/protected");
    redirect(
      withNotice(
        returnTo,
        { gateStatus: "granted", gateMsg: msg },
        "attendance"
      )
    );
  }

  async function undoCheckIn(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const memberId = formData.get("member_id") as string;
    const fullName = (formData.get("full_name") as string) || "Member";
    const checkInDate = (formData.get("check_in_date") as string) || "";
    const returnTo = safeReturnTo(
      (formData.get("return_to") as string) || "/protected"
    );

    if (!/^\d{4}-\d{2}-\d{2}$/.test(checkInDate)) {
      redirect(
        withNotice(
          returnTo,
          { error: "Invalid attendance date." },
          "attendance"
        )
      );
    }

    const { error: delError } = await supabase
      .from("check_ins")
      .delete()
      .eq("gym_id", targetGymId)
      .eq("member_id", memberId)
      .eq("checked_in_date", checkInDate);

    if (delError) {
      redirect(withNotice(returnTo, { error: delError.message }, "attendance"));
    }

    revalidatePath("/protected");
    redirect(
      withNotice(
        returnTo,
        {
          gateStatus: "granted",
          gateMsg: `Removed attendance mark for ${fullName} on ${checkInDate}.`,
        },
        "attendance"
      )
    );
  }

  const returnHref = buildFilterHref();

  const renderEditRow = (
    m: (typeof allMembers)[number],
    colSpan: number,
    expStr: string,
    dueAmt: number
  ) => (
    <tr key={m.id} className="border-b bg-muted/30">
      <td colSpan={colSpan} className="p-3">
        <form
          action={updateMember}
          className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center"
        >
          <input type="hidden" name="member_id" value={m.id} />
          <input type="hidden" name="return_to" value={returnHref} />
          <input
            name="reg_no"
            type="number"
            min={1}
            step={1}
            defaultValue={m.reg_no || ""}
            placeholder="Reg #"
            className="p-1.5 text-xs border rounded-lg bg-background font-mono"
          />
          <input
            name="full_name"
            defaultValue={m.full_name}
            required
            placeholder="Full Name"
            className="p-1.5 text-xs border rounded-lg bg-background"
          />
          <input
            name="father_husband_name"
            defaultValue={m.father_husband_name || ""}
            placeholder="Father / Husband Name"
            className="p-1.5 text-xs border rounded-lg bg-background"
          />
          <input
            name="cnic"
            defaultValue={m.cnic || ""}
            placeholder="CNIC"
            className="p-1.5 text-xs border rounded-lg bg-background"
          />
          <select
            name="gender"
            defaultValue={m.gender || "Male"}
            className="p-1.5 text-xs border rounded-lg bg-background"
          >
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
          <select
            name="status"
            defaultValue={m.status === "inactive" ? "inactive" : "active"}
            className="p-1.5 text-xs border rounded-lg bg-background"
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select
            name="training_option"
            defaultValue={getTrainingOptionFromMember(
              m.trainer_shift,
              m.class_enrolled
            )}
            className="p-1.5 text-xs border rounded-lg bg-background sm:col-span-2"
          >
            <option value="">None (Regular Gym Only)</option>
            <option value="morning_pt">Morning — Personal Training</option>
            <option value="morning_class">Morning — Class (Group)</option>
            <option value="evening_pt">Evening — Personal Training</option>
          </select>
          <input
            name="phone"
            defaultValue={m.phone}
            required
            placeholder="Phone"
            className="p-1.5 text-xs border rounded-lg bg-background"
          />
          <input
            name="emergency_contact"
            defaultValue={m.emergency_contact || ""}
            placeholder="Emergency Contact"
            className="p-1.5 text-xs border rounded-lg bg-background"
          />
          <input
            name="address"
            defaultValue={m.address || ""}
            placeholder="Address"
            className="p-1.5 text-xs border rounded-lg bg-background sm:col-span-2"
          />
          <select
            name="plan_id"
            defaultValue={m.plan_id || ""}
            className="p-1.5 text-xs border rounded-lg bg-background"
          >
            <option value="">Custom Gym Plan</option>
            {gymPlans.map((p) => (
              <option key={p.id} value={p.id}>
                {formatPlanOption(p)}
              </option>
            ))}
          </select>
          <input
            name="expiry_date"
            type="date"
            defaultValue={expStr || todayStr}
            required
            className="p-1.5 text-xs border rounded-lg bg-background"
          />
          <input
            name="due_amount"
            type="number"
            defaultValue={dueAmt}
            placeholder="Due Rs"
            className="p-1.5 text-xs border rounded-lg bg-background"
          />
          <div className="flex gap-2">
            <SubmitButton
              pendingText="Saving..."
              className="px-3 py-1.5 text-xs font-semibold bg-emerald-500 text-zinc-950 rounded-lg"
            >
              Save Changes
            </SubmitButton>
            <a
              href={returnHref}
              className="px-3 py-1.5 text-xs border rounded-lg hover:bg-muted"
            >
              Cancel
            </a>
          </div>
        </form>
      </td>
    </tr>
  );

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6 py-2">
      {errorMessage && (
        <div className="p-3.5 text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl">
          <strong>Error:</strong> {errorMessage}
        </div>
      )}

      {/* 1-Click Welcome Message + Gym Rules Banner right after registering an active member */}
      {welcomeName && welcomePhone && (
        <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/15 backdrop-blur-md flex flex-wrap justify-between items-center gap-3">
          <div className="text-sm text-emerald-300">
            <strong>
              {welcomeReg ? `#${welcomeReg} ` : ""}
              {welcomeName}
            </strong>{" "}
            registered successfully! Send the{" "}
            <strong>Welcome Message & Important Notes</strong> on WhatsApp:
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`https://wa.me/${welcomePhone}?text=${encodeURIComponent(
                buildWelcomeMessage(
                  String(gym.name || "Burn Lab Gym"),
                  welcomeName,
                  welcomeJoin || todayStr,
                  welcomeExpiry || todayStr,
                  welcomeReg
                )
              )}`}
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2 text-xs font-bold bg-emerald-500 text-zinc-950 rounded-lg hover:opacity-95 shadow-md"
            >
              Send Welcome + Rules on WhatsApp
            </a>
            <a
              href="/protected"
              className="px-3 py-2 text-xs border border-emerald-500/30 rounded-lg hover:bg-muted"
            >
              Dismiss
            </a>
          </div>
        </div>
      )}

      {gateStatus && gateMsg && (
        <div
          className={`p-4 rounded-xl border font-medium text-sm flex justify-between items-center backdrop-blur-md ${
            gateStatus === "granted"
              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400"
              : "bg-red-500/15 border-red-500/40 text-red-400"
          }`}
        >
          <span>{gateMsg}</span>
          <a href={buildFilterHref()} className="text-xs underline ml-4">
            Dismiss
          </a>
        </div>
      )}

      {/* Frosted Glass Gym Club Hero Banner */}
      <div className="relative overflow-hidden rounded-xl border border-emerald-500/20 bg-card/70 backdrop-blur-md p-5 shadow-lg">
        {isOwner && editGym === "1" ? (
          <form action={updateGymDetails} className="space-y-3">
            <input type="hidden" name="gym_id" value={gymId} />
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-500">
              Edit Gym Profile, Manager Access & Online Payment Accounts
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Gym Name *
                </label>
                <input
                  name="name"
                  defaultValue={gym.name}
                  required
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Gym Phone / WhatsApp
                </label>
                <input
                  name="phone"
                  defaultValue={gym.phone || ""}
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Address / City
                </label>
                <input
                  name="address"
                  defaultValue={gym.address || ""}
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] text-emerald-400 font-medium mb-1">
                  Manager Login Email (Optional)
                </label>
                <input
                  name="manager_email"
                  type="email"
                  defaultValue={gym.manager_email || ""}
                  placeholder="manager@gym.com"
                  className="w-full p-2 border border-emerald-500/40 rounded-lg bg-background/80 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-cyan-400 font-medium mb-1">
                Online Payment Accounts (Shown automatically in 2-day expiry,
                dues & inactive WhatsApp reminders)
              </label>
              <textarea
                name="payment_accounts"
                rows={5}
                defaultValue={gymPaymentAccounts}
                placeholder={`1. Meezan Bank — Account Title / Account # or IBAN\n2. EasyPaisa — Number\n3. NayaPay — Number`}
                className="w-full p-2.5 border border-cyan-500/35 rounded-lg bg-background/80 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
            </div>
            <div className="flex gap-2">
              <SubmitButton
                pendingText="Saving..."
                className="px-4 py-1.5 text-xs font-semibold bg-gradient-to-r from-emerald-500 to-teal-500 text-zinc-950 rounded-lg"
              >
                Save Gym Info
              </SubmitButton>
              <a
                href="/protected"
                className="px-4 py-1.5 text-xs border rounded-lg hover:bg-muted"
              >
                Cancel
              </a>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap justify-between items-center gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-500">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                {isManager
                  ? "Manager Portal (Limited Access)"
                  : "Live Club Operations"}
              </div>
              <div className="flex items-center gap-3">
                <img
                  src="/logo.png"
                  alt={gym.name}
                  className="h-12 w-12 rounded-xl object-contain bg-background/80 border border-emerald-500/30 p-1"
                />
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  {gym.name}
                </h1>
                {isOwner && (
                  <a
                    href="/protected?editGym=1"
                    className="px-2.5 py-1 text-[11px] font-medium border rounded-lg bg-background/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Edit Gym / Manager
                  </a>
                )}
              </div>
              <p className="text-xs sm:text-sm text-muted-foreground">
                {gym.address} • {gym.phone}
                {isOwner && gym.manager_email && (
                  <span className="ml-2 text-emerald-400">
                    • Manager: {gym.manager_email}
                  </span>
                )}
                {isOwner &&
                  (gymPaymentAccounts.trim() !== "" ? (
                    <span className="ml-2 text-cyan-400">
                      • Online payment accounts active
                    </span>
                  ) : (
                    <a
                      href="/protected?editGym=1"
                      className="ml-2 text-amber-400 underline"
                    >
                      • Add online payment accounts
                    </a>
                  ))}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#attendance"
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-blue-500/35 bg-blue-500/15 text-blue-400 hover:bg-blue-500/25 transition-colors"
              >
                Attendance Today: {checkedInIds.size}/{activeCount}
              </a>
              <ThemeSwitcher />
              {isOwner && (
                <form action={toggleBiometric}>
                  <input type="hidden" name="gym_id" value={gymId} />
                  <input
                    type="hidden"
                    name="biometric_enabled"
                    value={String(Boolean(gym.biometric_enabled))}
                  />
                  <SubmitButton
                    pendingText="Switching..."
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      gym.biometric_enabled
                        ? "bg-blue-500/15 border-blue-500/40 text-blue-400"
                        : "bg-muted/60 hover:bg-muted text-muted-foreground"
                    }`}
                  >
                    Biometric Gate:{" "}
                    {gym.biometric_enabled ? "ON (Pro)" : "OFF (Standard)"}
                  </SubmitButton>
                </form>
              )}
              <div className="px-3 py-1.5 rounded-lg bg-background/70 border text-xs text-muted-foreground">
                Date: <strong className="text-foreground">{todayStr}</strong>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Period Filter + Single Calendar Picker + Collection Health Bar */}
      <div className="rounded-xl border bg-card/60 backdrop-blur-md p-4 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="text-sm">
            Showing Report for:{" "}
            <strong className="text-emerald-500 font-semibold">
              {periodLabel}
            </strong>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { id: "current_month", label: "Current Month" },
              { id: "previous_month", label: "Previous Month" },
              { id: "this_year", label: "This Year" },
              { id: "all", label: "All Time" },
            ].map((tab) => (
              <a
                key={tab.id}
                href={buildFilterHref({
                  period: tab.id,
                  month: "",
                  from: "",
                  to: "",
                })}
                className={`px-3 py-1.5 rounded-lg border font-semibold transition-all ${
                  activePeriodMode === tab.id
                    ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-zinc-950 border-transparent shadow-md shadow-emerald-500/20"
                    : "bg-background/70 hover:bg-muted"
                }`}
              >
                {tab.label}
              </a>
            ))}
          </div>
        </div>

        {/* Single Calendar Picker */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-foreground/10">
          <form
            method="GET"
            action="/protected"
            className="flex flex-wrap items-center gap-2"
          >
            <input type="hidden" name="filter" value={filter} />
            <input type="hidden" name="q" value={q} />
            <input type="hidden" name="invQ" value={invQ} />
            <input type="hidden" name="inactQ" value={inactQ} />
            {selectedAttDate !== todayStr && (
              <input type="hidden" name="attDate" value={selectedAttDate} />
            )}
            {attFilter !== "all" && (
              <input type="hidden" name="attFilter" value={attFilter} />
            )}
            {attQ && <input type="hidden" name="attQ" value={attQ} />}
            {attMember && (
              <input type="hidden" name="attMember" value={attMember} />
            )}

            <label className="text-xs font-medium text-muted-foreground">
              Calendar:
            </label>
            <input
              name={from ? "from" : "month"}
              type={from ? "date" : "month"}
              defaultValue={from || month || `${curY}-${pad2(curM)}`}
              aria-label="Select month or date"
              className="px-2.5 py-1.5 text-xs border rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />

            <a
              href={buildFilterHref(
                from
                  ? { month: from.slice(0, 7), from: "", to: "" }
                  : { from: todayStr, to: todayStr, month: "" }
              )}
              className="px-2.5 py-1.5 text-xs border rounded-lg bg-background/60 hover:bg-muted"
            >
              {from ? "Month View" : "Exact Date"}
            </a>

            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/30 transition-colors"
            >
              Load Data
            </button>

            <a
              href={`/protected?period=current_month&filter=paid_period&from=${todayStr}&to=${todayStr}`}
              className="px-2.5 py-1.5 text-xs border rounded-lg bg-background/60 hover:bg-muted"
            >
              Today
            </a>

            {(month || from || to) && (
              <a
                href="/protected"
                className="px-2.5 py-1.5 text-xs border rounded-lg hover:bg-muted text-muted-foreground"
              >
                Clear
              </a>
            )}
          </form>

          <div className="text-xs text-muted-foreground">
            Paid in {periodLabel}:{" "}
            <strong className="text-emerald-400">
              {periodMembersList.length} members
            </strong>{" "}
            ({periodPayments.length} invoices)
          </div>
        </div>

        {/* Visual Fee Collection Progress Bar (Owner Only — Gym Fees Only) */}
        {isOwner && (
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>
                Gym Fee Collection Rate ({collectionRate}% collected • Excl.
                PT/Class)
              </span>
              <span>
                Rs. {gymCollections.toLocaleString()} collected / Rs.{" "}
                {totalBilled.toLocaleString()} total billed
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                style={{
                  width: `${Math.min(100, Math.max(0, collectionRate))}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Main Gym KPI Cards (PT & Class strictly excluded from Net Profit) */}
      <div
        className={`grid grid-cols-2 ${
          isOwner ? "md:grid-cols-6" : "md:grid-cols-2"
        } gap-3.5`}
      >
        <div className="p-4 border border-t-2 border-t-zinc-400 bg-card/70 backdrop-blur-md rounded-xl hover:-translate-y-0.5 transition-all">
          <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
            Active Now
          </p>
          <p className="text-2xl font-extrabold mt-1">{activeCount}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {inactiveCount} inactive below
          </p>
        </div>

        <a
          href={buildFilterHref({ filter: "joined_period" })}
          className="p-4 border border-t-2 border-t-blue-500 bg-card/70 backdrop-blur-md rounded-xl hover:-translate-y-0.5 hover:border-blue-500/60 transition-all"
        >
          <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
            New Joined
          </p>
          <p className="text-2xl font-extrabold mt-1 text-blue-500">
            +{newMembersInPeriod}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            In selected period
          </p>
        </a>

        {isOwner && (
          <>
            <div className="p-4 border border-t-2 border-t-emerald-500 bg-card/70 backdrop-blur-md rounded-xl hover:-translate-y-0.5 transition-all">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Collections
              </p>
              <p className="text-xl font-extrabold mt-1 text-emerald-500">
                Rs. {gymCollections.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Gym fees (excl. PT/Class)
              </p>
            </div>

            <a
              href={buildFilterHref({ filter: "dues" })}
              className="p-4 border border-t-2 border-t-amber-500 bg-card/70 backdrop-blur-md rounded-xl hover:-translate-y-0.5 hover:border-amber-500/60 transition-all"
            >
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Total Dues
              </p>
              <p className="text-xl font-extrabold mt-1 text-amber-500">
                Rs. {totalDues.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Pending recovery
              </p>
            </a>

            <div className="p-4 border border-t-2 border-t-rose-500 bg-card/70 backdrop-blur-md rounded-xl hover:-translate-y-0.5 transition-all">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Expenses
              </p>
              <p className="text-xl font-extrabold mt-1 text-rose-500">
                Rs. {totalExpenses.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Gym overhead
              </p>
            </div>

            <div className="p-4 border border-t-2 border-t-teal-400 bg-emerald-500/5 backdrop-blur-md rounded-xl hover:-translate-y-0.5 transition-all">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Net Profit
              </p>
              <p
                className={`text-xl font-extrabold mt-1 ${
                  netProfit >= 0 ? "text-emerald-400" : "text-rose-500"
                }`}
              >
                Rs. {netProfit.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Excl. PT & Class
              </p>
            </div>
          </>
        )}
      </div>

      {/* Separate Personal Training & Morning Class Section (Owner Only — Excluded from Net Profit) */}
      {isOwner && (
        <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 backdrop-blur-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-cyan-400 uppercase tracking-wider">
                Personal Training & Morning Class ({periodLabel})
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Tracked separately —{" "}
                <strong>not included in Gym Net Profit</strong>. Morning
                members take <strong>either PT or Class</strong>; both totals
                appear under <strong>Morning Training</strong>.
              </p>
            </div>
            {(filter === "morning" ||
              filter === "evening" ||
              filter === "pt") && (
              <a
                href={buildFilterHref({ filter: "all" })}
                className="px-2.5 py-1 text-xs border border-cyan-500/30 rounded-lg hover:bg-muted text-cyan-400"
              >
                Clear Shift Filter
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <a
              href={buildFilterHref({
                filter: filter === "morning" ? "all" : "morning",
              })}
              className={`p-4 border border-t-2 border-t-cyan-400 rounded-xl transition-all hover:-translate-y-0.5 ${
                filter === "morning"
                  ? "bg-cyan-500/15 border-cyan-400"
                  : "bg-card/80 hover:border-cyan-500/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-cyan-400 uppercase tracking-wider">
                  Morning Training
                </p>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                  {morningPtMembersCount} PT • {morningClassMembersCount} Class
                </span>
              </div>
              <p className="text-2xl font-extrabold mt-1 text-cyan-300">
                Rs. {morningTrainingTotal.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                PT: Rs. {morningPtAmount.toLocaleString()} • Class: Rs.{" "}
                {morningClassAmount.toLocaleString()}
              </p>
            </a>

            <a
              href={buildFilterHref({
                filter: filter === "evening" ? "all" : "evening",
              })}
              className={`p-4 border border-t-2 border-t-indigo-400 rounded-xl transition-all hover:-translate-y-0.5 ${
                filter === "evening"
                  ? "bg-indigo-500/15 border-indigo-400"
                  : "bg-card/80 hover:border-indigo-500/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-indigo-400 uppercase tracking-wider">
                  Evening Training
                </p>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                  {eveningMembersCount} PT active
                </span>
              </div>
              <p className="text-2xl font-extrabold mt-1 text-indigo-300">
                Rs. {eveningTrainingTotal.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Evening PT only (no class)
              </p>
            </a>

            <a
              href={buildFilterHref({ filter: filter === "pt" ? "all" : "pt" })}
              className={`p-4 border border-t-2 border-t-amber-400 rounded-xl transition-all hover:-translate-y-0.5 ${
                filter === "pt"
                  ? "bg-amber-500/15 border-amber-400"
                  : "bg-card/80 hover:border-amber-500/60"
              }`}
            >
              <p className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider">
                Total Personal Training
              </p>
              <p className="text-2xl font-extrabold mt-1 text-amber-300">
                Rs. {totalPersonalTraining.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Morning + Evening + Class (not in profit)
                {unassignedPtAmount > 0
                  ? ` • Unassigned: Rs. ${unassignedPtAmount.toLocaleString()}`
                  : ""}
              </p>
            </a>
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div
        className={`grid ${isOwner ? "md:grid-cols-3" : "md:grid-cols-2"} gap-5`}
      >
        {/* 1. Membership Plans (With Cardio / Without Cardio ONLY) */}
        <div className="p-5 border bg-card/75 backdrop-blur-md rounded-xl shadow-sm space-y-3.5">
          <div className="flex items-center gap-2">
            <span className="h-6 w-6 rounded-md bg-secondary flex items-center justify-center text-xs font-bold">
              1
            </span>
            <h2 className="text-base font-bold">Membership Plans</h2>
          </div>
          <p className="text-[11px] text-muted-foreground -mt-2">
            Gym fee plans only. Personal Training & Morning Class are selected
            separately inside Register Member.
          </p>
          <form action={addPlan} className="space-y-3">
            <input type="hidden" name="gym_id" value={gymId} />
            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                Package Name *
              </label>
              <input
                name="name"
                required
                placeholder="e.g. Standard Monthly, Gold"
                className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                Gym Fee Option *
              </label>
              <select
                name="plan_type"
                defaultValue="With Cardio"
                className="w-full p-2 border rounded-lg bg-background/80 text-sm"
              >
                {PLAN_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Duration (Days) *
                </label>
                <input
                  name="duration_days"
                  type="number"
                  min={1}
                  defaultValue={30}
                  required
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Gym Fee (Rs.) *
                </label>
                <input
                  name="price"
                  type="number"
                  min={0}
                  required
                  placeholder="3000"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </div>
            <SubmitButton
              pendingText="Adding Plan..."
              className="w-full py-2.5 bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-lg text-sm font-semibold transition-colors"
            >
              + Add Plan
            </SubmitButton>
          </form>

          {gymPlans.length > 0 && (
            <div className="pt-2 border-t space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Active Gym Plans ({gymPlans.length})
              </p>
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {gymPlans.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-start justify-between text-xs px-2.5 py-2 rounded-lg bg-background/60 border gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        {p.name}{" "}
                        {p.plan_type && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border ml-1 bg-emerald-500/10 text-emerald-400 border-emerald-500/20">
                            {p.plan_type}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        {p.duration_days}d • Rs.{" "}
                        {Number(p.price || 0).toLocaleString()}
                      </div>
                    </div>
                    {isOwner && (
                      <form action={deletePlan} className="inline shrink-0">
                        <input type="hidden" name="plan_id" value={p.id} />
                        <SubmitButton
                          pendingText="..."
                          className="text-muted-foreground hover:text-rose-500 font-bold px-1"
                        >
                          ×
                        </SubmitButton>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 2. Register Member + Old Inactive Entry + Reg # + Separate PT/Class */}
        <div className="p-5 border border-emerald-500/30 bg-card/80 backdrop-blur-md rounded-xl shadow-md space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-6 w-6 rounded-md bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs font-bold">
                2
              </span>
              <h2 className="text-base font-bold">Register Member & Fee</h2>
            </div>
            <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
              Next Auto: #{nextRegNo}
            </span>
          </div>
          <form action={addMember} className="space-y-2.5">
            <input type="hidden" name="gym_id" value={gymId} />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Registration # (Auto if blank)
                </label>
                <input
                  name="reg_no"
                  type="number"
                  min={1}
                  step={1}
                  placeholder={`Auto (${nextRegNo})`}
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Account Status *
                </label>
                <select
                  name="account_status"
                  defaultValue="active"
                  className="w-full p-2 border rounded-lg bg-background/80 text-xs font-medium"
                >
                  <option value="active">Active (New + Invoice)</option>
                  <option value="inactive">
                    Inactive (Old Member — No Invoice)
                  </option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Member Full Name *
                </label>
                <input
                  name="full_name"
                  required
                  placeholder="e.g. Ali Raza"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Father / Husband Name
                </label>
                <input
                  name="father_husband_name"
                  placeholder="e.g. Muhammad Hussain"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  CNIC
                </label>
                <input
                  name="cnic"
                  placeholder="35202-1234567-1"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Gender
                </label>
                <select
                  name="gender"
                  defaultValue="Male"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Date of Joining *
                </label>
                <input
                  name="join_date"
                  type="date"
                  defaultValue={todayStr}
                  required
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Expiry Date (Optional)
                </label>
                <input
                  name="expiry_date"
                  type="date"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                Mobile / WhatsApp Number *
              </label>
              <div className="flex gap-2">
                <select
                  name="country_code"
                  defaultValue="92"
                  className="p-2 border rounded-lg bg-background/80 text-xs font-medium w-[108px] shrink-0"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  name="phone"
                  required
                  placeholder="300 1234567"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Emergency Contact
                </label>
                <input
                  name="emergency_contact"
                  placeholder="0300 8452512"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Address
                </label>
                <input
                  name="address"
                  placeholder="House #, Block, City"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                Gym Plan (With Cardio / Without Cardio)
              </label>
              <select
                name="plan_id"
                className="w-full p-2 border rounded-lg bg-background/80 text-xs"
              >
                <option value="">Custom Gym Fee (type below)</option>
                {gymPlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatPlanOption(p)}
                  </option>
                ))}
              </select>
            </div>

            {/* Separate Personal Training / Morning Class selector (full keyboard allows typing Nil) */}
            <TrainerShiftFields />

            {/* Simple Registration Fee input (full keyboard allows typing Nil) */}
            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                Registration Fee Paid (Rs or Nil)
              </label>
              <input
                name="admission_fee"
                type="text"
                autoComplete="off"
                placeholder="e.g. 1000 or Nil"
                className="w-full p-2 border rounded-lg bg-background/80 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Gym Plan Fee Paid (Auto)
                </label>
                <input
                  name="fee_paid"
                  type="number"
                  min={0}
                  placeholder="Auto (Plan Fee)"
                  className="w-full p-2 border rounded-lg bg-background/80 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Gym Fee Due (Rs)
                </label>
                <input
                  name="due_amount"
                  type="number"
                  min={0}
                  placeholder="Auto (0)"
                  className="w-full p-2 border rounded-lg bg-background/80 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </div>

            <p className="text-[10px] text-muted-foreground leading-snug">
              PT or Class money splits automatically into its own receipt
              (excluded from Gym Net Profit). Selecting{" "}
              <strong>Inactive</strong> skips invoice creation.
            </p>

            <SubmitButton
              pendingText="Saving Member..."
              className="w-full py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 text-zinc-950 rounded-lg text-sm font-bold shadow-lg shadow-emerald-500/20 hover:opacity-95 transition-opacity"
            >
              + Register Member
            </SubmitButton>
          </form>
        </div>

        {/* 3. Log Gym Expense (Owner Only) */}
        {isOwner && (
          <div className="p-5 border bg-card/75 backdrop-blur-md rounded-xl shadow-sm space-y-3.5">
            <div className="flex items-center gap-2">
              <span className="h-6 w-6 rounded-md bg-rose-500/15 text-rose-400 flex items-center justify-center text-xs font-bold">
                3
              </span>
              <h2 className="text-base font-bold">Log Gym Expense</h2>
            </div>
            <form action={addExpense} className="space-y-3">
              <input type="hidden" name="gym_id" value={gymId} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">
                    Expense Title *
                  </label>
                  <input
                    name="title"
                    required
                    placeholder="e.g. Trainer Salary, Rent"
                    className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">
                    Expense Date *
                  </label>
                  <input
                    name="expense_date"
                    type="date"
                    defaultValue={todayStr}
                    required
                    className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">
                    Category
                  </label>
                  <select
                    name="category"
                    className="w-full p-2 border rounded-lg bg-background/80 text-sm"
                  >
                    <option value="Utilities">Utilities / Bill</option>
                    <option value="Rent">Rent</option>
                    <option value="Salary">Staff / Trainer Salary</option>
                    <option value="Maintenance">Equipment / AC</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">
                    Amount (Rs.) *
                  </label>
                  <input
                    name="amount"
                    type="number"
                    required
                    placeholder="2000"
                    className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                  />
                </div>
              </div>
              <SubmitButton
                pendingText="Recording..."
                className="w-full py-2.5 bg-rose-500/15 text-rose-400 border border-rose-500/30 rounded-lg text-sm font-semibold hover:bg-rose-500/25 transition-colors"
              >
                + Record Expense
              </SubmitButton>
            </form>
          </div>
        )}
      </div>

      {/* 4. Member Attendance Tracker (Daily Register + Quick Reg # Check-In + Monthly History) */}
      <div
        id="attendance"
        className="scroll-mt-4 border border-blue-500/30 bg-card/75 backdrop-blur-md rounded-xl overflow-hidden shadow-sm"
      >
        <div className="p-4 border-b border-blue-500/20 bg-blue-500/5 space-y-3">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h2 className="font-bold text-base text-blue-400">
                Attendance Register — {selectedAttDate}
                {selectedAttDate === todayStr && (
                  <span className="ml-2 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300">
                    Today
                  </span>
                )}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Track every active member&apos;s daily attendance, quick check-in by Reg #, or click <strong>History</strong> for a member&apos;s {attMonthLabel} calendar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-semibold">
                Present: {attPresentCount}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/25 font-semibold">
                Absent: {attAbsentCount}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/30 font-semibold">
                Rate: {attRate}%
              </span>
            </div>
          </div>

          {/* Date Controls + Quick Check-In by Reg # */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-blue-500/15">
            <form
              method="GET"
              action="/protected#attendance"
              className="flex flex-wrap items-center gap-1.5"
            >
              <input type="hidden" name="period" value={period} />
              <input type="hidden" name="filter" value={filter} />
              <input type="hidden" name="q" value={q} />
              <input type="hidden" name="invQ" value={invQ} />
              <input type="hidden" name="inactQ" value={inactQ} />
              <input type="hidden" name="attFilter" value={attFilter} />
              <input type="hidden" name="attQ" value={attQ} />
              {attMember && (
                <input type="hidden" name="attMember" value={attMember} />
              )}
              {month && <input type="hidden" name="month" value={month} />}
              {from && <input type="hidden" name="from" value={from} />}
              {to && <input type="hidden" name="to" value={to} />}

              <a
                href={`${buildFilterHref({ attDate: attPrevDate })}#attendance`}
                className="px-2.5 py-1.5 text-xs border rounded-lg bg-background/70 hover:bg-muted"
                title="Previous day"
              >
                ← Prev
              </a>
              <input
                name="attDate"
                type="date"
                defaultValue={selectedAttDate}
                aria-label="Attendance date"
                className="px-2.5 py-1.5 text-xs border rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/35 rounded-lg hover:bg-blue-500/30"
              >
                Go
              </button>
              <a
                href={`${buildFilterHref({ attDate: attNextDate })}#attendance`}
                className="px-2.5 py-1.5 text-xs border rounded-lg bg-background/70 hover:bg-muted"
                title="Next day"
              >
                Next →
              </a>
              {selectedAttDate !== todayStr && (
                <a
                  href={`${buildFilterHref({ attDate: "" })}#attendance`}
                  className="px-2.5 py-1.5 text-xs border border-blue-500/30 text-blue-400 rounded-lg hover:bg-muted"
                >
                  Today
                </a>
              )}
            </form>

            <form
              action={checkInByRegNo}
              className="flex items-center gap-1.5"
            >
              <input type="hidden" name="gym_id" value={gymId} />
              <input
                type="hidden"
                name="check_in_date"
                value={selectedAttDate}
              />
              <input type="hidden" name="return_to" value={returnHref} />
              <input
                name="reg_no"
                type="number"
                min={1}
                step={1}
                required
                placeholder="Quick Reg # (e.g. 42)"
                className="w-44 px-2.5 py-1.5 text-xs font-mono border border-emerald-500/40 rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
              <SubmitButton
                pendingText="Marking..."
                className="px-3 py-1.5 text-xs font-bold bg-emerald-500 text-zinc-950 rounded-lg hover:opacity-95"
              >
                ✓ Mark Present
              </SubmitButton>
            </form>
          </div>

          {/* Filter Tabs + Attendance Search */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {[
                { id: "all", label: `All (${attendancePool.length})` },
                { id: "present", label: `Present (${attPresentCount})` },
                { id: "absent", label: `Absent (${attAbsentCount})` },
              ].map((tab) => (
                <a
                  key={tab.id}
                  href={`${buildFilterHref({
                    attFilter: tab.id === "all" ? "" : tab.id,
                  })}#attendance`}
                  className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                    attFilter === tab.id
                      ? tab.id === "present"
                        ? "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold"
                        : tab.id === "absent"
                        ? "bg-rose-500 text-white border-rose-500 font-semibold"
                        : "bg-blue-500 text-white border-blue-500 font-semibold"
                      : "bg-background/60 hover:bg-muted"
                  }`}
                >
                  {tab.label}
                </a>
              ))}
            </div>

            <form
              method="GET"
              action="/protected#attendance"
              className="flex gap-1.5"
            >
              <input type="hidden" name="period" value={period} />
              <input type="hidden" name="filter" value={filter} />
              <input type="hidden" name="q" value={q} />
              <input type="hidden" name="invQ" value={invQ} />
              <input type="hidden" name="inactQ" value={inactQ} />
              {selectedAttDate !== todayStr && (
                <input type="hidden" name="attDate" value={selectedAttDate} />
              )}
              {attFilter !== "all" && (
                <input type="hidden" name="attFilter" value={attFilter} />
              )}
              {attMember && (
                <input type="hidden" name="attMember" value={attMember} />
              )}
              {month && <input type="hidden" name="month" value={month} />}
              {from && <input type="hidden" name="from" value={from} />}
              {to && <input type="hidden" name="to" value={to} />}
              <input
                name="attQ"
                defaultValue={attQ}
                placeholder="Filter Reg #, name, phone..."
                className="px-2.5 py-1 text-xs border rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              <button
                type="submit"
                className="px-2.5 py-1 text-xs font-medium border rounded-lg bg-secondary hover:bg-secondary/80"
              >
                Find
              </button>
              {attQ && (
                <a
                  href={`${buildFilterHref({ attQ: "" })}#attendance`}
                  className="px-2 py-1 text-xs border rounded-lg hover:bg-muted text-muted-foreground"
                >
                  ×
                </a>
              )}
            </form>
          </div>
        </div>

        {/* Expanded Per-Member Attendance History Panel */}
        {historyMember && (
          <div className="p-4 border-b border-blue-500/20 bg-blue-500/10 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div>
                <div className="text-sm font-bold text-blue-300">
                  Attendance History:{" "}
                  <span className="text-foreground">
                    {historyMember.reg_no ? `#${historyMember.reg_no} ` : ""}
                    {historyMember.full_name}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {attMonthLabel}:{" "}
                  <strong className="text-emerald-400">
                    {historyMonthDates.size} / {attMonthDays} days present
                  </strong>{" "}
                  • Showing latest {uniqueHistoryRows.length} visits overall
                </div>
              </div>
              <a
                href={`${buildFilterHref({ attMember: "" })}#attendance`}
                className="px-3 py-1 text-xs border rounded-lg bg-background/70 hover:bg-muted"
              >
                ✕ Close History
              </a>
            </div>

            {/* Compact Monthly Calendar Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3 rounded-lg border bg-background/60 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {attMonthLabel} Calendar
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
                  {Array.from({ length: attFirstWeekday }).map((_, idx) => (
                    <div key={`pad-${idx}`} />
                  ))}
                  {Array.from({ length: attMonthDays }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const dateKey = `${attY}-${pad2(attM)}-${pad2(dayNum)}`;
                    const visited = historyMonthDates.has(dateKey);
                    const isSelected = dateKey === selectedAttDate;
                    return (
                      <div
                        key={dateKey}
                        title={
                          visited
                            ? `${dateKey} — Present`
                            : `${dateKey} — Not marked`
                        }
                        className={`py-1.5 rounded text-center font-mono ${
                          visited
                            ? "bg-emerald-500/25 text-emerald-300 font-bold border border-emerald-500/40"
                            : "bg-muted/40 text-muted-foreground"
                        } ${isSelected ? "ring-2 ring-blue-400" : ""}`}
                      >
                        {dayNum}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-lg border bg-background/60 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Recent Check-In Log
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {uniqueHistoryRows.length > 0 ? (
                    uniqueHistoryRows.map((visit) => {
                      const timeStr = formatTimePKT(visit.created_at);
                      return (
                        <div
                          key={visit.checked_in_date}
                          className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded bg-muted/30 border"
                        >
                          <div>
                            <span className="font-mono font-semibold text-emerald-400">
                              {visit.checked_in_date}
                            </span>
                            {timeStr && (
                              <span className="text-[11px] text-muted-foreground ml-2">
                                {timeStr}
                              </span>
                            )}
                          </div>
                          <form action={undoCheckIn} className="inline">
                            <input type="hidden" name="gym_id" value={gymId} />
                            <input
                              type="hidden"
                              name="member_id"
                              value={historyMember.id}
                            />
                            <input
                              type="hidden"
                              name="full_name"
                              value={historyMember.full_name}
                            />
                            <input
                              type="hidden"
                              name="check_in_date"
                              value={visit.checked_in_date}
                            />
                            <input
                              type="hidden"
                              name="return_to"
                              value={returnHref}
                            />
                            <SubmitButton
                              pendingText="..."
                              className="text-[11px] text-rose-400 hover:underline"
                            >
                              Undo
                            </SubmitButton>
                          </form>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      No check-ins recorded yet for this member.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-sm text-left">
            <thead className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3">Reg #</th>
                <th className="p-3">Member</th>
                <th className="p-3">Status on {selectedAttDate}</th>
                <th className="p-3">Check-In Time</th>
                <th className="p-3">{attMonthLabel}</th>
                <th className="p-3">Last Visit ({attMonthLabel})</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAttendanceMembers.length > 0 ? (
                filteredAttendanceMembers.map((m) => {
                  const dayEntry = dayCheckInByMember.get(m.id);
                  const isPresent = Boolean(dayEntry);
                  const visitTime = dayEntry
                    ? formatTimePKT(dayEntry.created_at)
                    : "";
                  const monthCount = monthDatesByMember.get(m.id)?.size || 0;
                  const lastVisit = lastVisitInMonthByMember.get(m.id) || "";
                  const expStr = toDateStr(m.expiry_date, "");
                  const dueAmt = Number(m.due_amount || 0);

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
                          {m.trainer_shift === "morning" &&
                            Boolean(m.class_enrolled) && (
                              <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/15 text-amber-400">
                                Morning Class
                              </span>
                            )}
                          {m.trainer_shift === "morning" &&
                            !m.class_enrolled && (
                              <span className="px-1.5 py-0.5 text-[10px] rounded bg-cyan-500/15 text-cyan-400">
                                Morning PT
                              </span>
                            )}
                          {m.trainer_shift === "evening" && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-indigo-500/15 text-indigo-400">
                              Evening PT
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {m.phone}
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
                        {visitTime || (isPresent ? "Marked" : "—")}
                      </td>
                      <td className="p-3 text-xs">
                        <span className="font-bold text-foreground">
                          {monthCount}
                        </span>{" "}
                        <span className="text-muted-foreground">
                          {monthCount === 1 ? "day" : "days"}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-xs text-muted-foreground">
                        {lastVisit || "—"}
                      </td>
                      <td className="p-3 flex flex-wrap items-center gap-2">
                        {isPresent ? (
                          <form action={undoCheckIn} className="inline">
                            <input type="hidden" name="gym_id" value={gymId} />
                            <input
                              type="hidden"
                              name="member_id"
                              value={m.id}
                            />
                            <input
                              type="hidden"
                              name="full_name"
                              value={m.full_name}
                            />
                            <input
                              type="hidden"
                              name="check_in_date"
                              value={selectedAttDate}
                            />
                            <input
                              type="hidden"
                              name="return_to"
                              value={returnHref}
                            />
                            <SubmitButton
                              pendingText="..."
                              className="px-2.5 py-1 text-xs border border-rose-500/30 text-rose-400 rounded-lg hover:bg-rose-500/10"
                            >
                              Undo
                            </SubmitButton>
                          </form>
                        ) : (
                          <form action={checkInMember} className="inline">
                            <input type="hidden" name="gym_id" value={gymId} />
                            <input
                              type="hidden"
                              name="member_id"
                              value={m.id}
                            />
                            <input
                              type="hidden"
                              name="full_name"
                              value={m.full_name}
                            />
                            <input
                              type="hidden"
                              name="member_status"
                              value={m.status || "active"}
                            />
                            <input
                              type="hidden"
                              name="expiry_date"
                              value={expStr}
                            />
                            <input
                              type="hidden"
                              name="due_amount"
                              value={dueAmt}
                            />
                            <input
                              type="hidden"
                              name="check_in_date"
                              value={selectedAttDate}
                            />
                            <input
                              type="hidden"
                              name="return_to"
                              value={returnHref}
                            />
                            <input
                              type="hidden"
                              name="hash"
                              value="attendance"
                            />
                            <SubmitButton
                              pendingText="..."
                              className="px-2.5 py-1 text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/35 rounded-lg hover:bg-emerald-500/30"
                            >
                              Mark Present
                            </SubmitButton>
                          </form>
                        )}
                        <a
                          href={`${buildFilterHref({
                            attMember: attMember === m.id ? "" : m.id,
                          })}#attendance`}
                          className="text-xs text-blue-400 hover:underline font-medium"
                        >
                          {attMember === m.id ? "Hide" : "History"}
                        </a>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="p-6 text-center text-muted-foreground"
                  >
                    No matching members for this attendance filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Active & Period-Paid Members Directory */}
      <div className="border bg-card/75 backdrop-blur-md rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 border-b bg-muted/30 flex flex-wrap justify-between items-center gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold text-base">
              Members ({filteredMembers.length})
            </h2>
            <div className="flex flex-wrap gap-1.5 text-xs ml-1">
              <a
                href={buildFilterHref({ filter: "all" })}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "all"
                    ? "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Active ({activeCount})
              </a>
              <a
                href={buildFilterHref({ filter: "paid_period" })}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "paid_period"
                    ? "bg-teal-500 text-zinc-950 border-teal-500 font-semibold"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Paid ({periodMembersList.length})
              </a>
              <a
                href={buildFilterHref({ filter: "joined_period" })}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "joined_period"
                    ? "bg-blue-500 text-white border-blue-500"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Joined ({newMembersInPeriod})
              </a>
              <a
                href={buildFilterHref({ filter: "morning" })}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "morning"
                    ? "bg-cyan-500 text-zinc-950 border-cyan-500 font-semibold"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Morning ({morningMembersCount})
              </a>
              <a
                href={buildFilterHref({ filter: "evening" })}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "evening"
                    ? "bg-indigo-500 text-white border-indigo-500 font-semibold"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Evening ({eveningMembersCount})
              </a>
              <a
                href={buildFilterHref({ filter: "dues" })}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "dues"
                    ? "bg-amber-500 text-zinc-950 border-amber-500 font-semibold"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Has Dues
              </a>
              <a
                href={buildFilterHref({ filter: "expiring" })}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "expiring"
                    ? "bg-amber-500 text-zinc-950 border-amber-500 font-semibold"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Expiring in 2d ({expiringSoonCount})
              </a>
            </div>
          </div>

          <form method="GET" action="/protected" className="flex gap-2">
            <input type="hidden" name="period" value={period} />
            <input type="hidden" name="filter" value={filter} />
            <input type="hidden" name="invQ" value={invQ} />
            <input type="hidden" name="inactQ" value={inactQ} />
            {selectedAttDate !== todayStr && (
              <input type="hidden" name="attDate" value={selectedAttDate} />
            )}
            {attFilter !== "all" && (
              <input type="hidden" name="attFilter" value={attFilter} />
            )}
            {attQ && <input type="hidden" name="attQ" value={attQ} />}
            {attMember && (
              <input type="hidden" name="attMember" value={attMember} />
            )}
            {month && <input type="hidden" name="month" value={month} />}
            {from && <input type="hidden" name="from" value={from} />}
            {to && <input type="hidden" name="to" value={to} />}
            <input
              name="q"
              defaultValue={q}
              placeholder="Search Reg #, name, phone, CNIC..."
              className="px-3 py-1.5 text-sm border rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 text-sm font-medium border rounded-lg bg-secondary hover:bg-secondary/80 transition-colors"
            >
              Search
            </button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b bg-muted/20 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3.5">Reg #</th>
                <th className="p-3.5">Name / Profile</th>
                <th className="p-3.5">Phone</th>
                <th className="p-3.5">Gym Plan</th>
                <th className="p-3.5">Joined</th>
                <th className="p-3.5">Expiry</th>
                <th className="p-3.5">Dues</th>
                <th className="p-3.5">Gate Status</th>
                <th className="p-3.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredMembers.length > 0 ? (
                filteredMembers.map((m) => {
                  const isEditing = edit === m.id;
                  const joinStr = toDateStr(m.join_date, "");
                  const expStr = toDateStr(m.expiry_date, "");
                  const isInactive = isMemberInactive(m);
                  const daysLeft = expStr ? daysUntil(expStr) : 999;
                  const isExpiringInTwoDays =
                    !isInactive && expStr !== "" && expStr <= twoDaysStr;
                  const dueAmt = Number(m.due_amount || 0);
                  const isCheckedIn = checkedInIds.has(m.id);
                  const checkedInTime = formatTimePKT(
                    todayCheckInByMember.get(m.id)?.created_at
                  );
                  const monthVisits = monthDatesByMember.get(m.id)?.size || 0;
                  const waNumber = formatInternationalPhone(m.phone || "");
                  const planData = Array.isArray(m.plans)
                    ? m.plans[0]
                    : m.plans;
                  const planDays = Number(planData?.duration_days || 30);
                  const planRenewalAmount = Number(planData?.price || 0);

                  if (isEditing) {
                    return renderEditRow(m, 9, expStr, dueAmt);
                  }

                  return (
                    <tr
                      key={m.id}
                      className="border-b hover:bg-muted/20 transition-colors"
                    >
                      <td className="p-3.5 font-mono text-xs font-bold text-emerald-400">
                        {m.reg_no ? `#${m.reg_no}` : "—"}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-2 flex-wrap font-semibold">
                          <span>{m.full_name}</span>
                          {m.gender && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-muted text-muted-foreground">
                              {m.gender}
                            </span>
                          )}
                          {m.trainer_shift === "morning" &&
                            Boolean(m.class_enrolled) && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-500/15 text-amber-400 border border-amber-500/25">
                                Morning Class
                              </span>
                            )}
                          {m.trainer_shift === "morning" &&
                            !m.class_enrolled && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-cyan-500/15 text-cyan-400 border border-cyan-500/25">
                                Morning PT
                              </span>
                            )}
                          {m.trainer_shift === "evening" && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-500/15 text-indigo-400 border border-indigo-500/25">
                              Evening PT
                            </span>
                          )}
                          {paidMemberIdsInPeriod.has(m.id) && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                              Paid
                            </span>
                          )}
                          {isExpiringInTwoDays && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-500/15 text-amber-400 border border-amber-500/25">
                              Expiring Soon
                            </span>
                          )}
                        </div>
                        {(m.father_husband_name || m.cnic || m.address) && (
                          <div className="text-[11px] text-muted-foreground mt-0.5 space-x-2">
                            {m.father_husband_name && (
                              <span>S/O: {m.father_husband_name}</span>
                            )}
                            {m.cnic && <span>• CNIC: {m.cnic}</span>}
                            {m.address && <span>• {m.address}</span>}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-muted-foreground">
                        <div>{m.phone}</div>
                        {m.emergency_contact && (
                          <div className="text-[10px] text-muted-foreground">
                            Emerg: {m.emergency_contact}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div>{planData?.name || "Custom"}</div>
                        {planData?.plan_type && (
                          <div className="text-[10px] text-muted-foreground">
                            {planData.plan_type}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 font-mono text-xs text-muted-foreground">
                        {joinStr}
                      </td>
                      <td className="p-3.5 font-mono text-xs">
                        {expStr || "—"}
                      </td>
                      <td className="p-3.5">
                        {dueAmt > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-amber-500 font-semibold">
                              Rs. {dueAmt.toLocaleString()}
                            </span>
                            <form action={clearDue} className="inline">
                              <input
                                type="hidden"
                                name="gym_id"
                                value={gymId}
                              />
                              <input
                                type="hidden"
                                name="member_id"
                                value={m.id}
                              />
                              <input
                                type="hidden"
                                name="due_amount"
                                value={dueAmt}
                              />
                              <SubmitButton
                                pendingText="..."
                                className="px-2 py-0.5 text-[11px] font-medium bg-amber-500/20 text-amber-400 rounded-md hover:bg-amber-500/30"
                              >
                                Clear
                              </SubmitButton>
                            </form>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">
                            Clear
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            isInactive
                              ? "bg-rose-500/15 text-rose-400 border border-rose-500/25"
                              : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                          }`}
                        >
                          {isInactive ? "Blocked" : "Allowed"}
                        </span>
                        <div className="text-[10px] text-muted-foreground mt-1">
                          <a
                            href={`${buildFilterHref({
                              attMember: m.id,
                            })}#attendance`}
                            className="hover:underline"
                          >
                            {monthVisits}d in {attMonthLabel.split(" ")[0]}
                          </a>
                        </div>
                      </td>
                      <td className="p-3.5 flex flex-wrap items-center gap-2">
                        {isCheckedIn ? (
                          <span
                            title={checkedInTime || "Checked in today"}
                            className="px-2.5 py-1 text-xs font-semibold bg-blue-500/15 text-blue-400 rounded-lg"
                          >
                            ✓ Inside{checkedInTime ? ` ${checkedInTime}` : ""}
                          </span>
                        ) : (
                          <form action={checkInMember} className="inline">
                            <input type="hidden" name="gym_id" value={gymId} />
                            <input
                              type="hidden"
                              name="member_id"
                              value={m.id}
                            />
                            <input
                              type="hidden"
                              name="full_name"
                              value={m.full_name}
                            />
                            <input
                              type="hidden"
                              name="member_status"
                              value={m.status || "active"}
                            />
                            <input
                              type="hidden"
                              name="expiry_date"
                              value={expStr}
                            />
                            <input
                              type="hidden"
                              name="due_amount"
                              value={dueAmt}
                            />
                            <input
                              type="hidden"
                              name="check_in_date"
                              value={todayStr}
                            />
                            <input
                              type="hidden"
                              name="return_to"
                              value={returnHref}
                            />
                            <SubmitButton
                              pendingText="..."
                              className={`px-2.5 py-1 text-xs font-medium border rounded-lg ${
                                isInactive
                                  ? "border-rose-500/40 text-rose-400 hover:bg-rose-500/10"
                                  : "hover:bg-muted"
                              }`}
                            >
                              Check In
                            </SubmitButton>
                          </form>
                        )}

                        <form action={renewMember} className="inline">
                          <input type="hidden" name="gym_id" value={gymId} />
                          <input
                            type="hidden"
                            name="member_id"
                            value={m.id}
                          />
                          <input
                            type="hidden"
                            name="current_expiry"
                            value={expStr}
                          />
                          <input type="hidden" name="days" value={planDays} />
                          <input
                            type="hidden"
                            name="amount"
                            value={planRenewalAmount}
                          />
                          <input
                            type="hidden"
                            name="plan_type"
                            value={planData?.plan_type || ""}
                          />
                          <input
                            type="hidden"
                            name="trainer_shift"
                            value={m.trainer_shift || ""}
                          />
                          <SubmitButton
                            pendingText="Renewing..."
                            className="px-2.5 py-1 text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/30"
                          >
                            + Renew ({planDays}d)
                          </SubmitButton>
                        </form>

                        <a
                          href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                            buildWelcomeMessage(
                              String(gym.name || "Burn Lab Gym"),
                              m.full_name,
                              joinStr,
                              expStr,
                              m.reg_no
                            )
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-teal-400 hover:underline font-semibold"
                        >
                          Welcome
                        </a>

                        <a
                          href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                            buildFeeReminderMessage({
                              gymName: String(gym.name || "Burn Lab Gym"),
                              memberName: m.full_name,
                              expiryDate: expStr,
                              dueAmount: dueAmt,
                              mode: isInactive
                                ? "expired"
                                : isExpiringInTwoDays
                                ? "expiring"
                                : "active",
                              daysLeft,
                              paymentAccounts: gymPaymentAccounts,
                            })
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className={`text-xs hover:underline font-semibold ${
                            isExpiringInTwoDays
                              ? "text-amber-400"
                              : "text-emerald-500"
                          }`}
                        >
                          {isExpiringInTwoDays
                            ? `Remind (${
                                daysLeft === 0 ? "Today" : `${daysLeft}d`
                              })`
                            : "WhatsApp"}
                        </a>

                        <a
                          href={buildFilterHref({ edit: m.id })}
                          className="text-xs text-muted-foreground hover:text-foreground underline"
                        >
                          Edit
                        </a>

                        {isOwner && (
                          <form action={deleteMember} className="inline">
                            <input
                              type="hidden"
                              name="member_id"
                              value={m.id}
                            />
                            <SubmitButton
                              pendingText="..."
                              className="text-xs text-rose-500 hover:underline"
                            >
                              Delete
                            </SubmitButton>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={9}
                    className="p-6 text-center text-muted-foreground"
                  >
                    No matching members found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6. Dedicated Inactive / Old & Expired Members Section */}
      <div className="border border-rose-500/25 bg-card/75 backdrop-blur-md rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 border-b border-rose-500/20 bg-rose-500/5 flex flex-wrap justify-between items-center gap-3">
          <div className="space-y-0.5">
            <h2 className="font-bold text-base text-rose-400">
              Inactive / Old & Expired Members ({inactiveCount})
            </h2>
            <p className="text-xs text-muted-foreground">
              Click <strong>Activate</strong> to continue or change the Gym Plan,
              pick either Morning PT, Morning Class, or Evening PT separately,
              adjust fees up or down, and optionally charge a registration fee
              (defaults to Rs. 0 / Nil).
            </p>
          </div>
          <form method="GET" action="/protected" className="flex gap-2">
            <input type="hidden" name="period" value={period} />
            <input type="hidden" name="filter" value={filter} />
            <input type="hidden" name="q" value={q} />
            <input type="hidden" name="invQ" value={invQ} />
            {selectedAttDate !== todayStr && (
              <input type="hidden" name="attDate" value={selectedAttDate} />
            )}
            {attFilter !== "all" && (
              <input type="hidden" name="attFilter" value={attFilter} />
            )}
            {attQ && <input type="hidden" name="attQ" value={attQ} />}
            {attMember && (
              <input type="hidden" name="attMember" value={attMember} />
            )}
            {month && <input type="hidden" name="month" value={month} />}
            {from && <input type="hidden" name="from" value={from} />}
            {to && <input type="hidden" name="to" value={to} />}
            <input
              name="inactQ"
              defaultValue={inactQ}
              placeholder="Search Reg #, name, phone..."
              className="px-3 py-1.5 text-xs border rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium border rounded-lg bg-secondary hover:bg-secondary/80"
            >
              Find
            </button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b bg-muted/20 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3.5">Reg #</th>
                <th className="p-3.5">Name / Profile</th>
                <th className="p-3.5">Phone</th>
                <th className="p-3.5">Last Plan</th>
                <th className="p-3.5">Status / Expired</th>
                <th className="p-3.5">Dues</th>
                <th className="p-3.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInactiveMembers.length > 0 ? (
                filteredInactiveMembers.map((m) => {
                  const expStr = toDateStr(m.expiry_date, "");
                  const isManualInactive = m.status === "inactive";
                  const daysExpired =
                    expStr && expStr < todayStr ? daysSince(expStr) : 0;
                  const dueAmt = Number(m.due_amount || 0);
                  const waNumber = formatInternationalPhone(m.phone || "");
                  const planData = Array.isArray(m.plans)
                    ? m.plans[0]
                    : m.plans;
                  const isActivating = activate === m.id;
                  const isEditing = edit === m.id;

                  if (isEditing) {
                    return renderEditRow(m, 7, expStr, dueAmt);
                  }

                  if (isActivating) {
                    return (
                      <tr key={m.id} className="border-b bg-emerald-500/5">
                        <td colSpan={7} className="p-4">
                          <form action={activateMember} className="space-y-3">
                            <input type="hidden" name="gym_id" value={gymId} />
                            <input
                              type="hidden"
                              name="member_id"
                              value={m.id}
                            />
                            <input
                              type="hidden"
                              name="return_to"
                              value={returnHref}
                            />

                            <div className="flex flex-wrap justify-between items-center gap-2">
                              <div className="text-xs font-semibold text-emerald-400">
                                Activate Member:{" "}
                                <span className="text-foreground font-bold">
                                  {m.reg_no ? `#${m.reg_no} ` : ""}
                                  {m.full_name}
                                </span>
                                {planData?.name && (
                                  <span className="text-muted-foreground font-normal ml-2">
                                    (Old Plan: {planData.name}
                                    {planData.plan_type
                                      ? ` • ${planData.plan_type}`
                                      : ""}
                                    )
                                  </span>
                                )}
                              </div>
                              {dueAmt > 0 && (
                                <span className="text-[11px] text-amber-400 font-medium">
                                  Existing Due: Rs. {dueAmt.toLocaleString()}
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] text-muted-foreground mb-1">
                                  Gym Plan (Keep old or select new)
                                </label>
                                <select
                                  name="plan_id"
                                  defaultValue={
                                    planData?.plan_type === "Personal Training"
                                      ? ""
                                      : m.plan_id || ""
                                  }
                                  className="w-full p-2 text-xs border rounded-lg bg-background"
                                >
                                  <option value="">
                                    Custom Gym Plan (type fee below)
                                  </option>
                                  {gymPlans.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {formatPlanOption(p)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] text-muted-foreground mb-1">
                                  Activation / Start Date *
                                </label>
                                <input
                                  name="start_date"
                                  type="date"
                                  defaultValue={todayStr}
                                  required
                                  className="w-full p-2 text-xs border rounded-lg bg-background"
                                />
                              </div>
                            </div>

                            <TrainerShiftFields
                              defaultOption={getTrainingOptionFromMember(
                                m.trainer_shift,
                                m.class_enrolled
                              )}
                              compact
                            />

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              <div>
                                <label className="block text-[11px] text-muted-foreground mb-1">
                                  Duration Override (Days)
                                </label>
                                <input
                                  name="duration_days"
                                  type="number"
                                  min={1}
                                  placeholder={`Auto (${
                                    planData?.duration_days || 30
                                  }d)`}
                                  className="w-full p-2 text-xs border rounded-lg bg-background"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-muted-foreground mb-1">
                                  Gym Fee (Increase / Decrease)
                                </label>
                                <input
                                  name="plan_fee_paid"
                                  type="number"
                                  min={0}
                                  placeholder={`Auto (${Number(
                                    planData?.price || 0
                                  )})`}
                                  className="w-full p-2 text-xs border rounded-lg bg-background"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-emerald-400 font-medium mb-1">
                                  Registration Fee (Rs or Nil)
                                </label>
                                <input
                                  name="reg_fee"
                                  type="text"
                                  autoComplete="off"
                                  defaultValue="0"
                                  placeholder="0 or Nil"
                                  className="w-full p-2 text-xs border border-emerald-500/40 rounded-lg bg-background"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-muted-foreground mb-1">
                                  New Due Added (Rs)
                                </label>
                                <input
                                  name="new_due_amount"
                                  type="number"
                                  min={0}
                                  defaultValue={0}
                                  className="w-full p-2 text-xs border rounded-lg bg-background"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <p className="text-[11px] text-muted-foreground">
                                Leave Gym Fee blank to charge the selected
                                plan&apos;s rate, or type any lower/higher
                                amount cleanly.
                              </p>
                              <div className="flex gap-2">
                                <SubmitButton
                                  pendingText="Activating..."
                                  className="px-4 py-1.5 text-xs font-bold bg-emerald-500 text-zinc-950 rounded-lg hover:opacity-95"
                                >
                                  Confirm Activation & Invoice
                                </SubmitButton>
                                <a
                                  href={returnHref}
                                  className="px-3 py-1.5 text-xs border rounded-lg hover:bg-muted"
                                >
                                  Cancel
                                </a>
                              </div>
                            </div>
                          </form>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr
                      key={m.id}
                      className="border-b hover:bg-rose-500/5 transition-colors"
                    >
                      <td className="p-3.5 font-mono text-xs font-bold text-rose-400">
                        {m.reg_no ? `#${m.reg_no}` : "—"}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-1.5 flex-wrap font-semibold">
                          <span>{m.full_name}</span>
                          {m.trainer_shift === "morning" &&
                            Boolean(m.class_enrolled) && (
                              <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/15 text-amber-400">
                                Morning Class
                              </span>
                            )}
                          {m.trainer_shift === "morning" &&
                            !m.class_enrolled && (
                              <span className="px-1.5 py-0.5 text-[10px] rounded bg-cyan-500/15 text-cyan-400">
                                Morning PT
                              </span>
                            )}
                          {m.trainer_shift === "evening" && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-indigo-500/15 text-indigo-400">
                              Evening PT
                            </span>
                          )}
                        </div>
                        {(m.father_husband_name || m.cnic) && (
                          <div className="text-[11px] text-muted-foreground">
                            {m.father_husband_name && (
                              <span>S/O: {m.father_husband_name}</span>
                            )}
                            {m.cnic && (
                              <span>
                                {m.father_husband_name ? " • " : ""}CNIC:{" "}
                                {m.cnic}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-muted-foreground">{m.phone}</td>
                      <td className="p-3.5">
                        <div>{planData?.name || "Custom"}</div>
                        {planData?.plan_type && (
                          <div className="text-[10px] text-muted-foreground">
                            {planData.plan_type}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="font-mono text-xs text-rose-400">
                          {expStr || "—"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {isManualInactive
                            ? "Old / Manual Inactive"
                            : `${daysExpired} ${
                                daysExpired === 1 ? "day" : "days"
                              } ago`}
                        </div>
                      </td>
                      <td className="p-3.5">
                        {dueAmt > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-amber-500 font-semibold">
                              Rs. {dueAmt.toLocaleString()}
                            </span>
                            <form action={clearDue} className="inline">
                              <input
                                type="hidden"
                                name="gym_id"
                                value={gymId}
                              />
                              <input
                                type="hidden"
                                name="member_id"
                                value={m.id}
                              />
                              <input
                                type="hidden"
                                name="due_amount"
                                value={dueAmt}
                              />
                              <SubmitButton
                                pendingText="..."
                                className="px-2 py-0.5 text-[11px] font-medium bg-amber-500/20 text-amber-400 rounded-md hover:bg-amber-500/30"
                              >
                                Clear
                              </SubmitButton>
                            </form>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">
                            Clear
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 flex flex-wrap items-center gap-2">
                        <a
                          href={buildFilterHref({ activate: m.id, edit: "" })}
                          className="px-3 py-1 text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/30"
                        >
                          Activate
                        </a>

                        <a
                          href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                            buildFeeReminderMessage({
                              gymName: String(gym.name || "Burn Lab Gym"),
                              memberName: m.full_name,
                              expiryDate: expStr,
                              dueAmount: dueAmt,
                              mode: "inactive",
                              paymentAccounts: gymPaymentAccounts,
                            })
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-emerald-500 hover:underline font-semibold"
                        >
                          WhatsApp
                        </a>

                        <a
                          href={`${buildFilterHref({
                            attMember: m.id,
                          })}#attendance`}
                          className="text-xs text-blue-400 hover:underline font-medium"
                        >
                          History
                        </a>

                        <a
                          href={buildFilterHref({ edit: m.id, activate: "" })}
                          className="text-xs text-muted-foreground hover:text-foreground underline"
                        >
                          Edit
                        </a>

                        {isOwner && (
                          <form action={deleteMember} className="inline">
                            <input
                              type="hidden"
                              name="member_id"
                              value={m.id}
                            />
                            <SubmitButton
                              pendingText="..."
                              className="text-xs text-rose-500 hover:underline"
                            >
                              Delete
                            </SubmitButton>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="p-6 text-center text-muted-foreground"
                  >
                    No inactive members right now.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Owner Ledgers: Invoices (Both) & Gym Expenses (Owner Only) */}
      <div
        className={`grid ${isOwner ? "md:grid-cols-2" : "grid-cols-1"} gap-6`}
      >
        {/* Fee Receipts & Auto Invoices Ledger */}
        <div className="border bg-card/75 backdrop-blur-md rounded-xl overflow-hidden shadow-sm">
          <div className="p-4 border-b bg-muted/30 flex flex-wrap justify-between items-center gap-2">
            <div>
              <h2 className="font-bold text-base">
                Invoices ({filteredInvoices.length}) — {periodLabel}
              </h2>
              {(filter === "morning" ||
                filter === "evening" ||
                filter === "pt") && (
                <p className="text-[11px] text-cyan-400">
                  Filtered to{" "}
                  {filter === "morning"
                    ? "Morning Training (PT + Class)"
                    : filter === "evening"
                    ? "Evening Training (PT)"
                    : "All Personal Training & Class"}{" "}
                  •{" "}
                  <a
                    href={buildFilterHref({ filter: "all" })}
                    className="underline"
                  >
                    Show all
                  </a>
                </p>
              )}
            </div>
            <form method="GET" action="/protected" className="flex gap-1.5">
              <input type="hidden" name="period" value={period} />
              <input type="hidden" name="filter" value={filter} />
              <input type="hidden" name="q" value={q} />
              <input type="hidden" name="inactQ" value={inactQ} />
              {selectedAttDate !== todayStr && (
                <input type="hidden" name="attDate" value={selectedAttDate} />
              )}
              {attFilter !== "all" && (
                <input type="hidden" name="attFilter" value={attFilter} />
              )}
              {attQ && <input type="hidden" name="attQ" value={attQ} />}
              {attMember && (
                <input type="hidden" name="attMember" value={attMember} />
              )}
              {month && <input type="hidden" name="month" value={month} />}
              {from && <input type="hidden" name="from" value={from} />}
              {to && <input type="hidden" name="to" value={to} />}
              <input
                name="invQ"
                defaultValue={invQ}
                placeholder="INV-, Reg #, or member..."
                className="px-2.5 py-1 text-xs border rounded-lg bg-background/80 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
              <button
                type="submit"
                className="px-2.5 py-1 text-xs font-medium border rounded-lg bg-secondary hover:bg-secondary/80"
              >
                Find
              </button>
              {invQ && (
                <a
                  href={buildFilterHref({ invQ: "" })}
                  className="px-2 py-1 text-xs border rounded-lg hover:bg-muted text-muted-foreground"
                >
                  ×
                </a>
              )}
            </form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b bg-muted/20 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="p-3.5">Invoice</th>
                  <th className="p-3.5">Member</th>
                  <th className="p-3.5">Amount</th>
                  <th className="p-3.5">Receipt</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.length > 0 ? (
                  filteredInvoices.map((p) => {
                    const memberData = p.member_id
                      ? membersById.get(p.member_id)
                      : undefined;
                    const invoiceNo = `INV-${String(p.id)
                      .slice(0, 6)
                      .toUpperCase()}`;
                    const displayDate = toDateStr(p.paid_on || p.created_at);
                    const memberRegNo = memberData?.reg_no
                      ? String(memberData.reg_no)
                      : "";
                    const badge = getPaymentBadge(
                      p.payment_type,
                      p.trainer_shift
                    );
                    return (
                      <tr
                        key={p.id}
                        className="border-b hover:bg-muted/20 transition-colors"
                      >
                        <td className="p-3.5">
                          <div className="font-mono text-xs font-bold text-emerald-500">
                            {invoiceNo}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {displayDate}
                          </div>
                        </td>
                        <td className="p-3.5">
                          <div className="flex items-center gap-1.5 flex-wrap font-semibold">
                            {memberRegNo && (
                              <span className="font-mono text-xs text-emerald-400">
                                #{memberRegNo}
                              </span>
                            )}
                            <span>
                              {String(memberData?.full_name || "Member")}
                            </span>
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {String(p.notes || "")}
                          </div>
                        </td>
                        <td className="p-3.5 text-emerald-500 font-bold">
                          +Rs. {Number(p.amount).toLocaleString()}
                        </td>
                        <td className="p-3.5">
                          <InvoiceButton
                            invoiceNo={invoiceNo}
                            gymName={String(gym.name || "")}
                            gymPhone={String(gym.phone || "")}
                            gymAddress={String(gym.address || "")}
                            memberRegNo={memberRegNo}
                            memberName={String(
                              memberData?.full_name || "Member"
                            )}
                            memberPhone={String(memberData?.phone || "")}
                            amount={Number(p.amount || 0)}
                            dueAmount={Number(memberData?.due_amount || 0)}
                            paidOn={displayDate}
                            notes={String(p.notes || "Membership Fee")}
                          />
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td
                      colSpan={4}
                      className="p-5 text-center text-muted-foreground"
                    >
                      No matching invoices found in {periodLabel}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Expenses Ledger (Owner Only) */}
        {isOwner && (
          <div className="border bg-card/75 backdrop-blur-md rounded-xl overflow-hidden shadow-sm">
            <div className="p-4 border-b bg-muted/30 flex justify-between items-center">
              <h2 className="font-bold text-base">Expenses ({periodLabel})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="border-b bg-muted/20 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-3.5">Date</th>
                    <th className="p-3.5">Expense</th>
                    <th className="p-3.5">Category</th>
                    <th className="p-3.5">Amount</th>
                    <th className="p-3.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {periodExpenses.length > 0 ? (
                    periodExpenses.map((e) => (
                      <tr
                        key={e.id}
                        className="border-b hover:bg-muted/20 transition-colors"
                      >
                        <td className="p-3.5 font-mono text-xs">
                          {toDateStr(e.expense_date)}
                        </td>
                        <td className="p-3.5 font-semibold">{e.title}</td>
                        <td className="p-3.5 text-xs text-muted-foreground">
                          {e.category}
                        </td>
                        <td className="p-3.5 text-rose-400 font-bold">
                          -Rs. {Number(e.amount).toLocaleString()}
                        </td>
                        <td className="p-3.5 text-right">
                          <form action={deleteExpense} className="inline">
                            <input
                              type="hidden"
                              name="expense_id"
                              value={e.id}
                            />
                            <SubmitButton
                              pendingText="..."
                              className="text-xs text-muted-foreground hover:text-rose-500"
                            >
                              ×
                            </SubmitButton>
                          </form>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={5}
                        className="p-5 text-center text-muted-foreground"
                      >
                        No expenses logged in {periodLabel}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
