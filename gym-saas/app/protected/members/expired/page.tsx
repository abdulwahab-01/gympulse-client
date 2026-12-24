import { redirect } from "next/navigation";
import { getGymContext } from "@/lib/gym-auth";
import { loadMembersWorkspaceData } from "@/lib/gym-queries";
import { MembersWorkspace } from "@/components/members-workspace";

export default async function ExpiredMembersPage() {
  const ctx = await getGymContext();
  if (!ctx.user) redirect("/auth/login");
  if (!ctx.gym) redirect("/protected");
  const data = await loadMembersWorkspaceData(ctx.gym.id, ctx.todayStr);

  return (
    <MembersWorkspace
      mode="expired"
      title="Expired & 7-Day Grace Period"
      description="Expired members stay here instead of turning Inactive automatically. Only the owner decides Keep Active or Make Inactive."
      gym={ctx.gym}
      isOwner={ctx.isOwner}
      todayStr={ctx.todayStr}
      initialMembers={data.members}
      plans={data.plans}
      initialCheckedInMap={data.todayCheckedInMap}
      initialNotifications={data.notifications}
    />
  );
}
