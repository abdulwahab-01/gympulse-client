import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const SUPER_ADMIN_EMAIL = "abdulwaahab543@gmail.com";

export default async function SuperAdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Strictly block anyone except you
  if (!user || user.email !== SUPER_ADMIN_EMAIL) {
    redirect("/protected");
  }

  const { data: gyms } = await supabase
    .from("gyms")
    .select("*")
    .order("created_at", { ascending: false });

  async function extendSubscription(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const gymId = formData.get("gym_id") as string;
    const currentEnd = formData.get("current_end") as string;
    const today = new Date().toISOString().split("T")[0];

    const baseDate = new Date(currentEnd > today ? currentEnd : today);
    baseDate.setDate(baseDate.getDate() + 30);

    await supabase
      .from("gyms")
      .update({
        subscription_status: "active",
        subscription_ends_at: baseDate.toISOString().split("T")[0],
      })
      .eq("id", gymId);

    revalidatePath("/protected/admin");
    redirect("/protected/admin");
  }

  async function toggleSuspend(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const gymId = formData.get("gym_id") as string;
    const currentStatus = formData.get("current_status") as string;

    await supabase
      .from("gyms")
      .update({
        subscription_status:
          currentStatus === "suspended" ? "active" : "suspended",
      })
      .eq("id", gymId);

    revalidatePath("/protected/admin");
    redirect("/protected/admin");
  }

  async function deleteGymCompletely(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const gymId = formData.get("gym_id") as string;

    // Delete all child records first so foreign keys never block deletion
    await supabase.from("check_ins").delete().eq("gym_id", gymId);
    await supabase.from("payments").delete().eq("gym_id", gymId);
    await supabase.from("expenses").delete().eq("gym_id", gymId);
    await supabase.from("members").delete().eq("gym_id", gymId);
    await supabase.from("plans").delete().eq("gym_id", gymId);

    // Finally delete the gym itself
    await supabase.from("gyms").delete().eq("id", gymId);

    revalidatePath("/protected/admin");
    redirect("/protected/admin");
  }

  const todayStr = new Date().toISOString().split("T")[0];

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 py-4">
      <div className="flex justify-between items-center border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold">
            Platform Control Panel (Super Admin)
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage client gym subscriptions, renewals, and account lockouts.
          </p>
        </div>
        <a href="/protected" className="text-sm underline">
          ← Back to My Gym
        </a>
      </div>

      <div className="border rounded-lg overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="border-b bg-muted/30">
            <tr>
              <th className="p-3">Gym Name</th>
              <th className="p-3">Phone</th>
              <th className="p-3">License Expires</th>
              <th className="p-3">Status</th>
              <th className="p-3">Owner Control</th>
            </tr>
          </thead>
          <tbody>
            {(gyms || []).map((g) => {
              const isLocked =
                g.subscription_status === "suspended" ||
                g.subscription_ends_at < todayStr;

              return (
                <tr key={g.id} className="border-b">
                  <td className="p-3 font-medium">{g.name}</td>
                  <td className="p-3">{g.phone || "—"}</td>
                  <td className="p-3">{g.subscription_ends_at}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-medium ${
                        isLocked
                          ? "bg-red-500/15 text-red-500"
                          : "bg-green-500/15 text-green-500"
                      }`}
                    >
                      {isLocked ? "Locked / Expired" : "Active"}
                    </span>
                  </td>
                  <td className="p-3 flex flex-wrap gap-2">
                    <form action={extendSubscription}>
                      <input type="hidden" name="gym_id" value={g.id} />
                      <input
                        type="hidden"
                        name="current_end"
                        value={g.subscription_ends_at}
                      />
                      <button
                        type="submit"
                        className="px-3 py-1 text-xs bg-primary text-primary-foreground rounded font-medium"
                      >
                        +30 Days (Paid)
                      </button>
                    </form>

                    <form action={toggleSuspend}>
                      <input type="hidden" name="gym_id" value={g.id} />
                      <input
                        type="hidden"
                        name="current_status"
                        value={g.subscription_status}
                      />
                      <button
                        type="submit"
                        className="px-3 py-1 text-xs border rounded hover:bg-muted"
                      >
                        {g.subscription_status === "suspended"
                          ? "Unlock"
                          : "Suspend"}
                      </button>
                    </form>

                    <form action={deleteGymCompletely}>
                      <input type="hidden" name="gym_id" value={g.id} />
                      <button
                        type="submit"
                        className="px-3 py-1 text-xs bg-red-500/15 text-red-500 border border-red-500/30 rounded hover:bg-red-500/25 font-medium"
                      >
                        Delete All Data
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}