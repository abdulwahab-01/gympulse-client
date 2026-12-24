import { createClient } from "@/lib/supabase/server";
import { getTodayPKT, type GymRecord } from "@/lib/gym-helpers";

const SUPER_ADMIN_EMAIL = "abdulwaahab543@gmail.com";

export interface GymContext {
  user: { id: string; email: string } | null;
  gym: GymRecord | null;
  isOwner: boolean;
  isManager: boolean;
  isSubscriptionLocked: boolean;
  todayStr: string;
}

export async function getGymContext(): Promise<GymContext> {
  const todayStr = getTodayPKT();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      user: null,
      gym: null,
      isOwner: false,
      isManager: false,
      isSubscriptionLocked: false,
      todayStr,
    };
  }

  const userEmail = (user.email || "").trim().toLowerCase();

  // Check ownership first (avoids PostgREST OR parsing issues with special characters in emails)
  let { data: gym } = await supabase
    .from("gyms")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!gym) {
    const { data: mgrById } = await supabase
      .from("gyms")
      .select("*")
      .eq("manager_user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    gym = mgrById;
  }

  if (!gym && userEmail) {
    const { data: mgrByEmail } = await supabase
      .from("gyms")
      .select("*")
      .ilike("manager_email", userEmail)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    gym = mgrByEmail;
  }

  const isOwner = gym ? gym.owner_id === user.id : true;
  const isManager = Boolean(gym) && !isOwner;

  const isSubscriptionLocked = Boolean(
    gym &&
      userEmail !== SUPER_ADMIN_EMAIL &&
      (gym.subscription_status === "suspended" ||
        (gym.subscription_ends_at &&
          String(gym.subscription_ends_at).slice(0, 10) < todayStr))
  );

  return {
    user: { id: user.id, email: userEmail },
    gym: gym as GymRecord | null,
    isOwner,
    isManager,
    isSubscriptionLocked,
    todayStr,
  };
}

export async function requireGymAccess(options?: { ownerOnly?: boolean }) {
  const ctx = await getGymContext();
  if (!ctx.user) {
    throw new Error("Please log in again.");
  }
  if (!ctx.gym) {
    throw new Error("Gym profile not found.");
  }
  if (ctx.isSubscriptionLocked) {
    throw new Error("Your software subscription has expired.");
  }
  if (options?.ownerOnly && !ctx.isOwner) {
    throw new Error("Forbidden: Only the gym owner can perform this action.");
  }
  return {
    user: ctx.user,
    gym: ctx.gym,
    isOwner: ctx.isOwner,
    isManager: ctx.isManager,
    todayStr: ctx.todayStr,
  };
}
