import { redirect } from "next/navigation";
import { getGymContext } from "@/lib/gym-auth";
import { loadMembersWorkspaceData } from "@/lib/gym-queries";
import { MembersWorkspace } from "@/components/members-workspace";

export default async function InactiveMembersPage() {
  const ctx = await getGymContext();
  if (!ctx.user) redirect("/auth/login");
  if (!ctx.gym) redirect("/protected");
  const data = await loadMembersWorkspaceData(ctx.gym.id, ctx.todayStr);

  return (
    <MembersWorkspace
      mode="inactive"
      title="Inactive Members"
      description="Members deactivated manually by the owner or added as historical old records."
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
