import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getGymContext } from "@/lib/gym-auth";
import type { ExpenseRecord } from "@/lib/gym-helpers";
import { ExpensesWorkspace } from "@/components/expenses-workspace";

export default async function ExpensesPage() {
  const ctx = await getGymContext();
  if (!ctx.user) redirect("/auth/login");
  if (!ctx.gym) redirect("/protected");

  if (!ctx.isOwner) {
    return (
      <div className="max-w-md mx-auto mt-16 p-6 rounded-xl border border-amber-500/30 bg-amber-500/5 text-center space-y-3">
        <ShieldAlert className="h-8 w-8 text-amber-400 mx-auto" />
        <h1 className="text-lg font-bold">Owner Access Only</h1>
        <p className="text-sm text-muted-foreground">
          Only the gym owner can view or manage expenses.
        </p>
        <Link
          href="/protected"
          className="inline-block px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-zinc-950"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const supabase = await createClient();
  const allExpenses: ExpenseRecord[] = [];
  let queryError: string | null = null;
  const pageSize = 1000;

  for (let page = 0; page < 5; page++) {
    const start = page * pageSize;
    const { data, error } = await supabase
      .from("expenses")
      .select(
        "id, gym_id, title, category, amount, expense_date, is_paid, paid_at, created_at"
      )
      .eq("gym_id", ctx.gym.id)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(start, start + pageSize - 1);
    if (error) {
      queryError = error.message;
      break;
    }
    if (!data || data.length === 0) break;
    allExpenses.push(...(data as ExpenseRecord[]));
    if (data.length < pageSize) break;
  }

  return (
    <div className="space-y-4">
      {queryError && (
        <div className="p-3.5 text-sm text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl">
          <strong>Expenses loading error:</strong> {queryError}
        </div>
      )}
      <ExpensesWorkspace
        gymName={String(ctx.gym.name || "Burn Lab Gym")}
        todayStr={ctx.todayStr}
        initialExpenses={allExpenses}
      />
    </div>
  );
}
