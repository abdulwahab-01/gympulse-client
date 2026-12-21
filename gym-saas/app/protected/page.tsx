import { SubmitButton } from "@/components/submit-button";
import { InvoiceButton } from "@/components/invoice-button";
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

function buildWelcomeMessage(
  gymName: string,
  memberName: string,
  joinDate: string,
  expiryDate: string
) {
  return [
    `Assalam-o-Alaikum *${memberName}*!`,
    `Welcome to *${gymName}*! Your membership has been successfully registered.`,
    ``,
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

export default async function ProtectedDashboard({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    q?: string;
    invQ?: string;
    inactQ?: string;
    filter?: string;
    period?: string;
    month?: string;
    from?: string;
    to?: string;
    edit?: string;
    editGym?: string;
    gateStatus?: "granted" | "denied";
    gateMsg?: string;
    welcomeName?: string;
    welcomePhone?: string;
    welcomeJoin?: string;
    welcomeExpiry?: string;
  }>;
}) {
  const {
    error: errorMessage,
    q = "",
    invQ = "",
    inactQ = "",
    filter = "all",
    period = "current_month",
    month = "",
    from = "",
    to = "",
    edit = "",
    editGym = "",
    gateStatus,
    gateMsg,
    welcomeName = "",
    welcomePhone = "",
    welcomeJoin = "",
    welcomeExpiry = "",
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
            <label className="block text-sm font-medium mb-1">Address / City</label>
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
        <h1 className="text-2xl font-bold text-red-500">Subscription Expired</h1>
        <p className="text-sm text-muted-foreground">
          Your software license for <strong>{gym.name}</strong> expired on{" "}
          <strong>{String(gym.subscription_ends_at)}</strong>. All your member records
          are safely stored.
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
    periodLabel = new Date(Date.UTC(curY, curM - 1, 1)).toLocaleString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  } else if (period === "previous_month") {
    const prevY = curM === 1 ? curY - 1 : curY;
    const prevM = curM === 1 ? 12 : curM - 1;
    periodStart = `${prevY}-${pad2(prevM)}-01`;
    periodEnd = `${prevY}-${pad2(prevM)}-${pad2(lastDayOfMonth(prevY, prevM))}`;
    periodLabel = new Date(Date.UTC(prevY, prevM - 1, 1)).toLocaleString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  } else if (period === "this_year") {
    periodStart = `${curY}-01-01`;
    periodEnd = `${curY}-12-31`;
    periodLabel = `Year ${curY}`;
  }

  // 2 days before expiry reminder window
  const twoDaysFromNow = new Date(pktNow.getTime() + 2 * 24 * 60 * 60 * 1000);
  const twoDaysStr = twoDaysFromNow.toISOString().split("T")[0];

  const [
    { data: plans },
    { data: members },
    { data: payments },
    { data: expenses },
    { data: todayCheckIns },
  ] = await Promise.all([
    supabase
      .from("plans")
      .select("id, name, duration_days, price")
      .eq("gym_id", gymId)
      .order("price"),
    supabase
      .from("members")
      .select(
        "id, full_name, father_husband_name, cnic, gender, phone, emergency_contact, address, plan_id, join_date, expiry_date, due_amount, plans(id, name, duration_days, price)"
      )
      .eq("gym_id", gymId)
      .order("expiry_date", { ascending: true }),
    supabase
      .from("payments")
      .select("id, paid_on, created_at, amount, notes, member_id")
      .eq("gym_id", gymId)
      .gte("paid_on", periodStart)
      .lte("paid_on", periodEnd)
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200),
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
      .select("member_id")
      .eq("gym_id", gymId)
      .eq("checked_in_date", todayStr),
  ]);

  const checkedInIds = new Set((todayCheckIns || []).map((c) => c.member_id));

  const toDateStr = (val: unknown, fallback = todayStr) => {
    if (!val) return fallback;
    if (val instanceof Date) return val.toISOString().slice(0, 10);
    return String(val).slice(0, 10);
  };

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

  const allMembers = members || [];
  const membersById = new Map(allMembers.map((m) => [m.id, m]));

  const activeMembersList = allMembers.filter(
    (m) => toDateStr(m.expiry_date, "") >= todayStr
  );
  const inactiveMembersList = allMembers.filter(
    (m) => toDateStr(m.expiry_date, "") < todayStr
  );

  const activeCount = activeMembersList.length;
  const inactiveCount = inactiveMembersList.length;
  const newMembersInPeriod = allMembers.filter((m) => {
    const jd = toDateStr(m.join_date);
    return jd >= periodStart && jd <= periodEnd;
  }).length;
  const expiringSoonCount = activeMembersList.filter(
    (m) => toDateStr(m.expiry_date, "") <= twoDaysStr
  ).length;

  const periodPayments = (payments || []).filter((p) => {
    const d = toDateStr(p.paid_on || p.created_at);
    return d >= periodStart && d <= periodEnd;
  });

  const paidMemberIdsInPeriod = new Set(
    periodPayments.map((p) => p.member_id).filter(Boolean)
  );
  const periodMembersList = allMembers.filter((m) =>
    paidMemberIdsInPeriod.has(m.id)
  );

  const filteredInvoices = periodPayments.filter((p) => {
    if (!invQ.trim()) return true;
    const queryLower = invQ.trim().toLowerCase();
    const invoiceNo = `inv-${String(p.id).slice(0, 6).toLowerCase()}`;
    const memberData = p.member_id ? membersById.get(p.member_id) : undefined;
    const mName = String(memberData?.full_name || "").toLowerCase();
    const mPhone = String(memberData?.phone || "").toLowerCase();
    const notesStr = String(p.notes || "").toLowerCase();
    return (
      invoiceNo.includes(queryLower) ||
      mName.includes(queryLower) ||
      mPhone.includes(queryLower) ||
      notesStr.includes(queryLower)
    );
  });

  const periodExpenses = (expenses || []).filter((e) => {
    const d = toDateStr(e.expense_date);
    return d >= periodStart && d <= periodEnd;
  });

  const totalCollections = periodPayments.reduce(
    (sum, p) => sum + Number(p.amount || 0),
    0
  );
  const totalDues = allMembers.reduce(
    (sum, m) => sum + Number(m.due_amount || 0),
    0
  );
  const totalExpenses = periodExpenses.reduce(
    (sum, e) => sum + Number(e.amount || 0),
    0
  );
  const netProfit = totalCollections - totalExpenses;
  const totalBilled = totalCollections + totalDues;
  const collectionRate =
    totalBilled > 0 ? Math.round((totalCollections / totalBilled) * 100) : 100;

  const hasCustomDateFilter = Boolean(
    (from && from.trim()) || (month && /^\d{4}-\d{2}$/.test(month))
  );

  const filteredMembers = allMembers.filter((m) => {
    const matchesSearch =
      !q ||
      (m.full_name || "").toLowerCase().includes(q.toLowerCase()) ||
      (m.phone || "").includes(q) ||
      (m.cnic || "").includes(q);
    if (!matchesSearch) return false;
    if (filter === "paid_period") {
      return paidMemberIdsInPeriod.has(m.id);
    }
    if (filter === "joined_period") {
      const jd = toDateStr(m.join_date);
      return jd >= periodStart && jd <= periodEnd;
    }
    if (filter === "expiring") {
      const ed = toDateStr(m.expiry_date, "");
      return ed >= todayStr && ed <= twoDaysStr;
    }
    if (filter === "dues") return Number(m.due_amount || 0) > 0;

    if (hasCustomDateFilter) {
      return (
        toDateStr(m.expiry_date, "") >= todayStr ||
        paidMemberIdsInPeriod.has(m.id)
      );
    }
    return toDateStr(m.expiry_date, "") >= todayStr;
  });

  const filteredInactiveMembers = inactiveMembersList.filter((m) => {
    if (!inactQ.trim()) return true;
    const lower = inactQ.trim().toLowerCase();
    return (
      (m.full_name || "").toLowerCase().includes(lower) ||
      (m.phone || "").toLowerCase().includes(lower) ||
      (m.cnic || "").toLowerCase().includes(lower)
    );
  });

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

    const { error: updateError } = await supabase
      .from("gyms")
      .update({
        name: newName.trim(),
        phone: newPhone.trim(),
        address: newAddress.trim(),
        manager_email: newManagerEmail || null,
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
    const { error: planError } = await supabase.from("plans").insert({
      gym_id: targetGymId,
      name: formData.get("name") as string,
      duration_days: Number(formData.get("duration_days")),
      price: Number(formData.get("price")),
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

    await supabase.from("members").update({ plan_id: null }).eq("plan_id", planId);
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
      const fullName = ((formData.get("full_name") as string) || "").trim();
      const fatherHusbandName = ((formData.get("father_husband_name") as string) || "").trim();
      const cnic = ((formData.get("cnic") as string) || "").trim();
      const gender = ((formData.get("gender") as string) || "Male").trim();
      const emergencyContact = ((formData.get("emergency_contact") as string) || "").trim();
      const address = ((formData.get("address") as string) || "").trim();
      const rawJoinDate = (formData.get("join_date") as string) || "";
      const rawAdmissionFee = (formData.get("admission_fee") as string) || "";
      const admissionStatus =
        (formData.get("admission_status") as string) || "paid";
      const rawFeePaid = (formData.get("fee_paid") as string) || "";
      const rawDueAmount = (formData.get("due_amount") as string) || "";
      const countryCode = (formData.get("country_code") as string) || "92";
      const rawPhone = (formData.get("phone") as string) || "";
      const formattedPhone = formatInternationalPhone(rawPhone, countryCode);

      let days = 30;
      let planPrice = 0;
      let planName = "";

      if (planId) {
        const { data: selectedPlan } = await supabase
          .from("plans")
          .select("name, duration_days, price")
          .eq("id", planId)
          .maybeSingle();

        if (selectedPlan) {
          days = selectedPlan.duration_days || 30;
          planPrice = Number(selectedPlan.price || 0);
          planName = selectedPlan.name || "";
        }
      }

      const admissionFee =
        rawAdmissionFee.trim() !== "" ? Math.max(0, Number(rawAdmissionFee)) : 0;

      const paidAdmission = admissionStatus === "paid" ? admissionFee : 0;
      const unpaidAdmission = admissionStatus === "unpaid" ? admissionFee : 0;

      const planPaid =
        rawFeePaid.trim() !== "" ? Math.max(0, Number(rawFeePaid)) : planPrice;
      const feePaid = planPaid + paidAdmission;

      const dueAmount =
        rawDueAmount.trim() !== ""
          ? Math.max(0, Number(rawDueAmount)) + unpaidAdmission
          : Math.max(0, planPrice - planPaid) + unpaidAdmission;

      const joinDateStr =
        rawJoinDate.trim() !== ""
          ? rawJoinDate.trim().slice(0, 10)
          : new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().split("T")[0];
      const [jy, jm, jd] = joinDateStr.split("-").map(Number);
      const expiryDate = new Date(Date.UTC(jy, jm - 1, jd + days));
      const expiryDateStr = expiryDate.toISOString().split("T")[0];

      const { data: insertedMembers, error: memberError } = await supabase
        .from("members")
        .insert({
          gym_id: targetGymId,
          plan_id: planId,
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
          status: "active",
        })
        .select("id");

      if (memberError) {
        redirectUrl = `/protected?error=${encodeURIComponent(memberError.message)}`;
      } else {
        const newMemberId = insertedMembers?.[0]?.id;
        if (newMemberId && feePaid > 0) {
          const baseLabel = planName ? `${planName} fee` : "Registration fee";
          const admissionLabel =
            paidAdmission > 0
              ? ` + Rs. ${paidAdmission.toLocaleString()} admission`
              : "";
          const dueLabel =
            dueAmount > 0 ? ` (Rs. ${dueAmount.toLocaleString()} due)` : "";

          const { error: payError } = await supabase.from("payments").insert({
            gym_id: targetGymId,
            member_id: newMemberId,
            amount: feePaid,
            paid_on: joinDateStr,
            payment_method: "cash",
            notes: `${baseLabel}${admissionLabel}${dueLabel}`,
          });

          if (payError) {
            redirectUrl = `/protected?error=${encodeURIComponent(payError.message)}`;
          }
        }

        if (!redirectUrl && formattedPhone) {
          redirectUrl = `/protected?welcomeName=${encodeURIComponent(
            fullName
          )}&welcomePhone=${encodeURIComponent(
            formattedPhone
          )}&welcomeJoin=${encodeURIComponent(
            joinDateStr
          )}&welcomeExpiry=${encodeURIComponent(expiryDateStr)}`;
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to register member";
      redirectUrl = `/protected?error=${encodeURIComponent(msg)}`;
    }

    revalidatePath("/protected");
    if (redirectUrl) {
      redirect(redirectUrl);
    }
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

    await Promise.all([
      supabase.from("members").update({ due_amount: 0 }).eq("id", memberId),
      supabase.from("payments").insert({
        gym_id: targetGymId,
        member_id: memberId,
        amount: dueAmount,
        paid_on: paidDateStr,
        payment_method: "cash",
        notes: "Pending dues cleared",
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

    const { error: updateError } = await supabase
      .from("members")
      .update({
        full_name: formData.get("full_name") as string,
        father_husband_name: ((formData.get("father_husband_name") as string) || "").trim() || null,
        cnic: ((formData.get("cnic") as string) || "").trim() || null,
        gender: ((formData.get("gender") as string) || "").trim() || null,
        phone: formData.get("phone") as string,
        emergency_contact: ((formData.get("emergency_contact") as string) || "").trim() || null,
        address: ((formData.get("address") as string) || "").trim() || null,
        plan_id: planId,
        expiry_date: formData.get("expiry_date") as string,
        due_amount: Number(formData.get("due_amount") || 0),
      })
      .eq("id", memberId);

    if (updateError) {
      redirect(`/protected?error=${encodeURIComponent(updateError.message)}`);
    }

    revalidatePath("/protected");
    redirect("/protected");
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
        notes: `Renewal (+${daysToAdd} days)`,
      });
    }

    revalidatePath("/protected");
  }

  async function checkInMember(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const targetGymId = formData.get("gym_id") as string;
    const memberId = formData.get("member_id") as string;
    const fullName = formData.get("full_name") as string;
    const expiryDate = formData.get("expiry_date") as string;
    const dueAmount = Number(formData.get("due_amount") || 0);
    const today = new Date(Date.now() + 5 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];

    if (expiryDate < today) {
      redirect(
        `/protected?gateStatus=denied&gateMsg=${encodeURIComponent(
          `ACCESS DENIED — ${fullName}'s membership expired on ${expiryDate}. Collect renewal fee before entry.`
        )}`
      );
    }

    const { error: checkInError } = await supabase.from("check_ins").insert({
      gym_id: targetGymId,
      member_id: memberId,
      checked_in_date: today,
    });

    if (checkInError) {
      redirect(`/protected?error=${encodeURIComponent(checkInError.message)}`);
    }

    const msg =
      dueAmount > 0
        ? `ACCESS GRANTED — ${fullName} checked in (Reminder: Rs. ${dueAmount.toLocaleString()} due pending).`
        : `ACCESS GRANTED — ${fullName} checked in (Valid until ${expiryDate}).`;

    revalidatePath("/protected");
    redirect(
      `/protected?gateStatus=granted&gateMsg=${encodeURIComponent(msg)}`
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6 py-2">
      {errorMessage && (
        <div className="p-3.5 text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl">
          <strong>Error:</strong> {errorMessage}
        </div>
      )}

      {/* 1-Click Welcome Message + Gym Rules Banner right after registering a member */}
      {welcomeName && welcomePhone && (
        <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/15 backdrop-blur-md flex flex-wrap justify-between items-center gap-3">
          <div className="text-sm text-emerald-300">
            <strong>{welcomeName}</strong> registered successfully! Send the{" "}
            <strong>Welcome Message & Important Notes</strong> on WhatsApp:
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`https://wa.me/${welcomePhone}?text=${encodeURIComponent(
                buildWelcomeMessage(
                  String(gym.name || "Burn Lab Gym"),
                  welcomeName,
                  welcomeJoin || todayStr,
                  welcomeExpiry || todayStr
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
          <a href="/protected" className="text-xs underline ml-4">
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
              Edit Gym Profile & Manager Access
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
                {isManager ? "Manager Portal (Limited Access)" : "Live Club Operations"}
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
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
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
                    Biometric Gate: {gym.biometric_enabled ? "ON (Pro)" : "OFF (Standard)"}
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
                href={`/protected?period=${tab.id}&filter=${filter}&q=${encodeURIComponent(q)}&invQ=${encodeURIComponent(invQ)}`}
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
              href={`/protected?period=${period}&filter=${filter}&q=${encodeURIComponent(q)}&invQ=${encodeURIComponent(invQ)}${
                from
                  ? `&month=${from.slice(0, 7)}`
                  : `&from=${todayStr}&to=${todayStr}`
              }`}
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

        {/* Visual Fee Collection Progress Bar (Owner Only) */}
        {isOwner && (
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>Fee Collection Rate ({collectionRate}% collected)</span>
              <span>
                Rs. {totalCollections.toLocaleString()} collected / Rs.{" "}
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

      {/* KPI Cards */}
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
          href={`/protected?period=${period}&filter=joined_period${month ? `&month=${month}` : ""}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`}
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
                Rs. {totalCollections.toLocaleString()}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Cash received
              </p>
            </div>

            <a
              href={`/protected?period=${period}&filter=dues${month ? `&month=${month}` : ""}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`}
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
                After expenses
              </p>
            </div>
          </>
        )}
      </div>

      {/* Quick Actions */}
      <div className={`grid ${isOwner ? "md:grid-cols-3" : "md:grid-cols-2"} gap-5`}>
        {/* 1. Add & Manage Membership Plans */}
        <div className="p-5 border bg-card/75 backdrop-blur-md rounded-xl shadow-sm space-y-3.5">
          <div className="flex items-center gap-2">
            <span className="h-6 w-6 rounded-md bg-secondary flex items-center justify-center text-xs font-bold">
              1
            </span>
            <h2 className="text-base font-bold">Membership Plans</h2>
          </div>
          <form action={addPlan} className="space-y-3">
            <input type="hidden" name="gym_id" value={gymId} />
            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                Package Name
              </label>
              <input
                name="name"
                required
                placeholder="e.g. Monthly Cardio + Weights"
                className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Duration (Days)
                </label>
                <input
                  name="duration_days"
                  type="number"
                  defaultValue={30}
                  required
                  placeholder="30"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Fee (Rs.)
                </label>
                <input
                  name="price"
                  type="number"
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

          {plans && plans.length > 0 && (
            <div className="pt-2 border-t space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Active Plans ({plans.length})
              </p>
              <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                {plans.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-background/60 border"
                  >
                    <span className="truncate font-medium">
                      {p.name}{" "}
                      <span className="text-muted-foreground">
                        ({p.duration_days}d • Rs. {Number(p.price).toLocaleString()})
                      </span>
                    </span>
                    {isOwner && (
                      <form action={deletePlan} className="inline ml-2 shrink-0">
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

        {/* 2. Register Member + Full Profile Details */}
        <div className="p-5 border border-emerald-500/30 bg-card/80 backdrop-blur-md rounded-xl shadow-md space-y-3.5">
          <div className="flex items-center gap-2">
            <span className="h-6 w-6 rounded-md bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs font-bold">
              2
            </span>
            <h2 className="text-base font-bold">Register Member & Fee</h2>
          </div>
          <form action={addMember} className="space-y-2.5">
            <input type="hidden" name="gym_id" value={gymId} />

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
                  Emergency Contact
                </label>
                <input
                  name="emergency_contact"
                  placeholder="0300 8452512"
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

            <div>
              <label className="block text-[11px] text-muted-foreground mb-1">
                Address
              </label>
              <input
                name="address"
                placeholder="House #, Block, Society / City"
                className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Plan
                </label>
                <select
                  name="plan_id"
                  className="w-full p-2 border rounded-lg bg-background/80 text-xs"
                >
                  <option value="">Custom</option>
                  {plans?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.price})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Admission (Rs)
                </label>
                <input
                  name="admission_fee"
                  type="number"
                  placeholder="0"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Admission Status
                </label>
                <select
                  name="admission_status"
                  defaultValue="paid"
                  className="w-full p-2 border rounded-lg bg-background/80 text-xs"
                >
                  <option value="paid">Paid (Collection)</option>
                  <option value="unpaid">Unpaid (Due)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Plan Fee Paid (Rs)
                </label>
                <input
                  name="fee_paid"
                  type="number"
                  placeholder="Auto (Full Plan)"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div>
                <label className="block text-[11px] text-muted-foreground mb-1">
                  Plan Fee Due (Rs)
                </label>
                <input
                  name="due_amount"
                  type="number"
                  placeholder="Auto (0)"
                  className="w-full p-2 border rounded-lg bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </div>

            <SubmitButton
              pendingText="Registering..."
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

      {/* 4. Active & Period-Paid Members Directory */}
      <div className="border bg-card/75 backdrop-blur-md rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 border-b bg-muted/30 flex flex-wrap justify-between items-center gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold text-base">
              Members ({filteredMembers.length})
            </h2>
            <div className="flex flex-wrap gap-1.5 text-xs ml-1">
              <a
                href={`/protected?period=${period}&filter=all&invQ=${encodeURIComponent(invQ)}${month ? `&month=${month}` : ""}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "all"
                    ? "bg-emerald-500 text-zinc-950 border-emerald-500 font-semibold"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Active ({activeCount})
              </a>
              <a
                href={`/protected?period=${period}&filter=paid_period&invQ=${encodeURIComponent(invQ)}${month ? `&month=${month}` : ""}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "paid_period"
                    ? "bg-teal-500 text-zinc-950 border-teal-500 font-semibold"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Paid ({periodMembersList.length})
              </a>
              <a
                href={`/protected?period=${period}&filter=joined_period&invQ=${encodeURIComponent(invQ)}${month ? `&month=${month}` : ""}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "joined_period"
                    ? "bg-blue-500 text-white border-blue-500"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Joined ({newMembersInPeriod})
              </a>
              <a
                href={`/protected?period=${period}&filter=dues&invQ=${encodeURIComponent(invQ)}${month ? `&month=${month}` : ""}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`}
                className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  filter === "dues"
                    ? "bg-amber-500 text-zinc-950 border-amber-500 font-semibold"
                    : "bg-background/60 hover:bg-muted"
                }`}
              >
                Has Dues
              </a>
              <a
                href={`/protected?period=${period}&filter=expiring&invQ=${encodeURIComponent(invQ)}${month ? `&month=${month}` : ""}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`}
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
            {month && <input type="hidden" name="month" value={month} />}
            {from && <input type="hidden" name="from" value={from} />}
            {to && <input type="hidden" name="to" value={to} />}
            <input
              name="q"
              defaultValue={q}
              placeholder="Search name, phone, CNIC..."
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
                <th className="p-3.5">Name / Profile</th>
                <th className="p-3.5">Phone</th>
                <th className="p-3.5">Plan</th>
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
                  const isExpired = expStr < todayStr;
                  const isExpiringInTwoDays = !isExpired && expStr <= twoDaysStr;
                  const dueAmt = Number(m.due_amount || 0);
                  const isCheckedIn = checkedInIds.has(m.id);
                  const waNumber = formatInternationalPhone(m.phone || "");
                  const planData = Array.isArray(m.plans) ? m.plans[0] : m.plans;
                  const planDays = planData?.duration_days || 30;
                  const planPrice = planData?.price || 0;

                  if (isEditing) {
                    return (
                      <tr key={m.id} className="border-b bg-muted/30">
                        <td colSpan={8} className="p-3">
                          <form
                            action={updateMember}
                            className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center"
                          >
                            <input type="hidden" name="member_id" value={m.id} />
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
                              className="p-1.5 text-xs border rounded-lg bg-background"
                            />
                            <select
                              name="plan_id"
                              defaultValue={m.plan_id || ""}
                              className="p-1.5 text-xs border rounded-lg bg-background"
                            >
                              <option value="">Custom Plan</option>
                              {plans?.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                            <input
                              name="expiry_date"
                              type="date"
                              defaultValue={expStr}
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
                            <div className="flex gap-2 sm:col-span-2">
                              <SubmitButton
                                pendingText="Saving..."
                                className="px-3 py-1.5 text-xs font-semibold bg-emerald-500 text-zinc-950 rounded-lg"
                              >
                                Save
                              </SubmitButton>
                              <a
                                href={`/protected?period=${period}&filter=${filter}&q=${encodeURIComponent(q)}&invQ=${encodeURIComponent(invQ)}`}
                                className="px-3 py-1.5 text-xs border rounded-lg hover:bg-muted"
                              >
                                Cancel
                              </a>
                            </div>
                          </form>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr
                      key={m.id}
                      className="border-b hover:bg-muted/20 transition-colors"
                    >
                      <td className="p-3.5">
                        <div className="flex items-center gap-2 flex-wrap font-semibold">
                          <span>{m.full_name}</span>
                          {m.gender && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-muted text-muted-foreground">
                              {m.gender}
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
                            {m.father_husband_name && <span>S/O: {m.father_husband_name}</span>}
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
                      <td className="p-3.5">{planData?.name || "Custom"}</td>
                      <td className="p-3.5 font-mono text-xs text-muted-foreground">
                        {joinStr}
                      </td>
                      <td className="p-3.5 font-mono text-xs">{expStr}</td>
                      <td className="p-3.5">
                        {dueAmt > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-amber-500 font-semibold">
                              Rs. {dueAmt.toLocaleString()}
                            </span>
                            <form action={clearDue} className="inline">
                              <input type="hidden" name="gym_id" value={gymId} />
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
                            isExpired
                              ? "bg-rose-500/15 text-rose-400 border border-rose-500/25"
                              : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                          }`}
                        >
                          {isExpired ? "Blocked (Expired)" : "Allowed"}
                        </span>
                      </td>
                      <td className="p-3.5 flex flex-wrap items-center gap-2">
                        {isCheckedIn ? (
                          <span className="px-2.5 py-1 text-xs font-semibold bg-blue-500/15 text-blue-400 rounded-lg">
                            ✓ Inside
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
                              name="expiry_date"
                              value={expStr}
                            />
                            <input
                              type="hidden"
                              name="due_amount"
                              value={dueAmt}
                            />
                            <SubmitButton
                              pendingText="..."
                              className={`px-2.5 py-1 text-xs font-medium border rounded-lg ${
                                isExpired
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
                            value={planPrice}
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
                              expStr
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
                            isExpired
                              ? `Assalam-o-Alaikum ${m.full_name}, your membership at ${gym.name} expired on ${expStr}.${
                                  dueAmt > 0
                                    ? ` Pending balance due: Rs. ${dueAmt}.`
                                    : ""
                                } Please visit reception to renew.`
                              : isExpiringInTwoDays
                              ? `Assalam-o-Alaikum ${m.full_name}, Reminder: Your membership at ${gym.name} is going to expire in 2 days (on ${expStr}).${
                                  dueAmt > 0
                                    ? ` Pending balance due: Rs. ${dueAmt}.`
                                    : ""
                                } Please renew on time to continue uninterrupted access.`
                              : `Assalam-o-Alaikum ${m.full_name}, your membership at ${gym.name} expires on ${expStr}.${
                                  dueAmt > 0
                                    ? ` Pending balance due: Rs. ${dueAmt}.`
                                    : ""
                                } Please visit reception to clear/renew.`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-emerald-500 hover:underline font-semibold"
                        >
                          WhatsApp
                        </a>

                        <a
                          href={`/protected?period=${period}&filter=${filter}&q=${encodeURIComponent(
                            q
                          )}&invQ=${encodeURIComponent(invQ)}&edit=${m.id}`}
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
                    colSpan={8}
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

      {/* 5. Dedicated Inactive / Expired Members Section */}
      <div className="border border-rose-500/25 bg-card/75 backdrop-blur-md rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 border-b border-rose-500/20 bg-rose-500/5 flex flex-wrap justify-between items-center gap-3">
          <div className="space-y-0.5">
            <h2 className="font-bold text-base text-rose-400">
              Inactive / Expired Members ({inactiveCount})
            </h2>
            <p className="text-xs text-muted-foreground">
              Members whose plan period has ended. Renewing charges only the monthly plan fee (no admission fee).
            </p>
          </div>
          <form method="GET" action="/protected" className="flex gap-2">
            <input type="hidden" name="period" value={period} />
            <input type="hidden" name="filter" value={filter} />
            <input type="hidden" name="q" value={q} />
            <input type="hidden" name="invQ" value={invQ} />
            {month && <input type="hidden" name="month" value={month} />}
            {from && <input type="hidden" name="from" value={from} />}
            {to && <input type="hidden" name="to" value={to} />}
            <input
              name="inactQ"
              defaultValue={inactQ}
              placeholder="Search inactive..."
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
                <th className="p-3.5">Name</th>
                <th className="p-3.5">Phone</th>
                <th className="p-3.5">Last Plan</th>
                <th className="p-3.5">Expired On</th>
                <th className="p-3.5">Dues</th>
                <th className="p-3.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInactiveMembers.length > 0 ? (
                filteredInactiveMembers.map((m) => {
                  const expStr = toDateStr(m.expiry_date, "");
                  const daysExpired = daysSince(expStr);
                  const dueAmt = Number(m.due_amount || 0);
                  const waNumber = formatInternationalPhone(m.phone || "");
                  const planData = Array.isArray(m.plans) ? m.plans[0] : m.plans;
                  const planDays = planData?.duration_days || 30;
                  const planPrice = planData?.price || 0;

                  return (
                    <tr
                      key={m.id}
                      className="border-b hover:bg-rose-500/5 transition-colors"
                    >
                      <td className="p-3.5 font-semibold">{m.full_name}</td>
                      <td className="p-3.5 text-muted-foreground">{m.phone}</td>
                      <td className="p-3.5">{planData?.name || "Custom"}</td>
                      <td className="p-3.5">
                        <div className="font-mono text-xs text-rose-400">
                          {expStr}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {daysExpired} {daysExpired === 1 ? "day" : "days"} ago
                        </div>
                      </td>
                      <td className="p-3.5">
                        {dueAmt > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-amber-500 font-semibold">
                              Rs. {dueAmt.toLocaleString()}
                            </span>
                            <form action={clearDue} className="inline">
                              <input type="hidden" name="gym_id" value={gymId} />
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
                            value={planPrice}
                          />
                          <SubmitButton
                            pendingText="Renewing..."
                            className="px-2.5 py-1 text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/30"
                          >
                            Reactivate ({planDays}d)
                          </SubmitButton>
                        </form>

                        <a
                          href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                            `Assalam-o-Alaikum ${m.full_name}, your membership at ${gym.name} expired on ${expStr}.${
                              dueAmt > 0
                                ? ` Pending balance due: Rs. ${dueAmt}.`
                                : ""
                            } Please visit reception to renew your plan.`
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-emerald-500 hover:underline font-semibold"
                        >
                          WhatsApp
                        </a>

                        <a
                          href={`/protected?period=${period}&filter=${filter}&q=${encodeURIComponent(
                            q
                          )}&invQ=${encodeURIComponent(invQ)}&edit=${m.id}`}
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
                    colSpan={6}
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
      <div className={`grid ${isOwner ? "md:grid-cols-2" : "grid-cols-1"} gap-6`}>
        {/* Fee Receipts & Auto Invoices Ledger */}
        <div className="border bg-card/75 backdrop-blur-md rounded-xl overflow-hidden shadow-sm">
          <div className="p-4 border-b bg-muted/30 flex flex-wrap justify-between items-center gap-2">
            <h2 className="font-bold text-base">
              Invoices ({filteredInvoices.length}) — {periodLabel}
            </h2>
            <form method="GET" action="/protected" className="flex gap-1.5">
              <input type="hidden" name="period" value={period} />
              <input type="hidden" name="filter" value={filter} />
              <input type="hidden" name="q" value={q} />
              {month && <input type="hidden" name="month" value={month} />}
              {from && <input type="hidden" name="from" value={from} />}
              {to && <input type="hidden" name="to" value={to} />}
              <input
                name="invQ"
                defaultValue={invQ}
                placeholder="Search INV- or member..."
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
                  href={`/protected?period=${period}&filter=${filter}&q=${encodeURIComponent(q)}${month ? `&month=${month}` : ""}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`}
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
                    const memberData = p.member_id ? membersById.get(p.member_id) : undefined;
                    const invoiceNo = `INV-${String(p.id).slice(0, 6).toUpperCase()}`;
                    const displayDate = toDateStr(p.paid_on || p.created_at);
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
                          <div className="font-semibold">
                            {String(memberData?.full_name || "Member")}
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
                            memberName={String(memberData?.full_name || "Member")}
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
