import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getGymContext } from "@/lib/gym-auth";
import { getMemberLifecycle } from "@/lib/gym-helpers";
import { SidebarNav, type SidebarCounts } from "@/components/sidebar-nav";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getGymContext();

  if (!ctx.user) {
    redirect("/auth/login");
  }

  // First-time gym setup renders without sidebar
  if (!ctx.gym) {
    return (
      <div className="min-h-screen w-full p-4 sm:p-6 flex items-start justify-center">
        {children}
      </div>
    );
  }

  // Subscription lock screen preserves client support flow
  if (ctx.isSubscriptionLocked) {
    return (
      <div className="max-w-md mx-auto mt-16 p-6 border border-red-500/30 bg-red-500/5 rounded-xl text-center space-y-4">
        <h1 className="text-2xl font-bold text-red-500">
          Subscription Expired
        </h1>
        <p className="text-sm text-muted-foreground">
          Your software license for <strong>{ctx.gym.name}</strong> expired on{" "}
          <strong>{String(ctx.gym.subscription_ends_at)}</strong>. All your
          member records are safely stored.
        </p>
        <p className="text-sm">
          Please clear your monthly software fee to restore instant access.
        </p>
        <a
          href={`https://wa.me/923114533365?text=${encodeURIComponent(
            `Assalam-o-Alaikum, I want to renew the software subscription for ${ctx.gym.name}.`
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

  // Lightweight count query for sidebar badges
  const supabase = await createClient();
  const { data: memberStatuses } = await supabase
    .from("members")
    .select("status, expiry_date, owner_decision_status")
    .eq("gym_id", ctx.gym.id);

  const counts: SidebarCounts = {
    all: 0,
    active: 0,
    inactive: 0,
    expired: 0,
    pendingDecision: 0,
  };

  for (const row of memberStatuses || []) {
    counts.all += 1;
    const life = getMemberLifecycle(row, ctx.todayStr);
    if (life.isInactive) {
      counts.inactive += 1;
    } else if (life.isExpired) {
      counts.expired += 1;
      if (life.needsOwnerDecision) counts.pendingDecision += 1;
    } else {
      counts.active += 1;
    }
  }

  return (
    <SidebarNav
      gymName={String(ctx.gym.name || "Burn Lab Gym")}
      gymAddress={String(ctx.gym.address || "")}
      userEmail={ctx.user.email}
      isOwner={ctx.isOwner}
      counts={counts}
    >
      {children}
    </SidebarNav>
  );
}
