import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getGymContext } from "@/lib/gym-auth";
import {
  lastDayOfMonth,
  pad2,
  toDateStr,
  type MemberRecord,
} from "@/lib/gym-helpers";
import { AttendanceWorkspace } from "@/components/attendance-workspace";

export default async function AttendancePage() {
  const ctx = await getGymContext();
  if (!ctx.user) redirect("/auth/login");
  if (!ctx.gym) redirect("/protected");

  const supabase = await createClient();
  const [curY, curM] = ctx.todayStr.split("-").map(Number);
  const monthStart = `${curY}-${pad2(curM)}-01`;
  const monthEnd = `${curY}-${pad2(curM)}-${pad2(lastDayOfMonth(curY, curM))}`;

  async function fetchMonthCheckIns() {
    const all: Array<{ member_id: string | null; checked_in_date: string | null }> = [];
    const pageSize = 1000;
    for (let page = 0; page < 10; page++) {
      const start = page * pageSize;
      const { data, error } = await supabase
        .from("check_ins")
        .select("member_id, checked_in_date")
        .eq("gym_id", ctx.gym!.id)
        .gte("checked_in_date", monthStart)
        .lte("checked_in_date", monthEnd)
        .order("checked_in_date", { ascending: false })
        .range(start, start + pageSize - 1);
      if (error || !data || data.length === 0) break;
      all.push(...data);
      if (data.length < pageSize) break;
    }
    return all;
  }

  const [{ data: members }, { data: dayRows }, monthRows] = await Promise.all([
    supabase
      .from("members")
      .select(
        "id, gym_id, reg_no, plan_id, full_name, father_husband_name, cnic, gender, phone, emergency_contact, address, join_date, expiry_date, status, trainer_shift, class_enrolled, due_amount, owner_decision_status, plans(id, name, plan_type, duration_days, price)"
      )
      .eq("gym_id", ctx.gym.id)
      .order("reg_no", { ascending: true }),
    supabase
      .from("check_ins")
      .select("member_id, created_at")
      .eq("gym_id", ctx.gym.id)
      .eq("checked_in_date", ctx.todayStr),
    fetchMonthCheckIns(),
  ]);

  const initialDayMap: Record<string, string> = {};
  for (const r of dayRows || []) {
    if (r.member_id && !initialDayMap[r.member_id]) {
      initialDayMap[r.member_id] = r.created_at ? String(r.created_at) : "marked";
    }
  }

  const grouped: Record<string, Set<string>> = {};
  const initialLastVisit: Record<string, string> = {};
  for (const r of monthRows) {
    if (!r.member_id) continue;
    const dStr = toDateStr(r.checked_in_date, "");
    if (!dStr) continue;
    if (!grouped[r.member_id]) grouped[r.member_id] = new Set();
    grouped[r.member_id].add(dStr);
    if (!initialLastVisit[r.member_id] || dStr > initialLastVisit[r.member_id]) {
      initialLastVisit[r.member_id] = dStr;
    }
  }

  const initialMonthDates: Record<string, string[]> = {};
  for (const [mid, set] of Object.entries(grouped)) {
    initialMonthDates[mid] = Array.from(set);
  }

  return (
    <AttendanceWorkspace
      gymId={ctx.gym.id}
      gymName={String(ctx.gym.name || "Burn Lab Gym")}
      todayStr={ctx.todayStr}
      initialMembers={(members || []) as MemberRecord[]}
      initialDayMap={initialDayMap}
      initialMonthDates={initialMonthDates}
      initialLastVisit={initialLastVisit}
    />
  );
}
