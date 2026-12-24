/**
 * The workspace's members, as BuildBase lists them (CR-129), for an Owner or
 * Admin to pick whose member attributes to set. The signed-in person is left
 * out: they are "You", whose values the API names `me`. A membership whose
 * person BuildBase did not fill in has no name to show, so it is left out too.
 */
import { useSaaSAuth, useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQuery } from "@tanstack/react-query";

export interface TeamMember {
  /** The member's BuildBase user id, as the member value routes take it. */
  id: string;
  name: string;
}

export function useTeamMembers(enabled: boolean) {
  const { currentWorkspace, getUsers } = useSaaSWorkspaces();
  const myId = useSaaSAuth().user?.id ?? null;
  const workspaceId = currentWorkspace?._id ?? null;
  return useQuery({
    queryKey: ["workspaceMembers", workspaceId],
    enabled: enabled && workspaceId !== null,
    queryFn: async (): Promise<TeamMember[]> => {
      const users = await getUsers(workspaceId ?? "");
      const team: TeamMember[] = [];
      for (const membership of users) {
        const { user } = membership;
        if (typeof user === "string" || user._id === myId) continue;
        team.push({ id: user._id, name: user.name === "" ? user.email : user.name });
      }
      return team.sort((a, b) => a.name.localeCompare(b.name));
    },
  });
}

/** Reads a user id as a person: "You", a member's name, or the words for someone not known here. */
export function usePersonName(words: {
  you: string;
  someone: string;
}): (id: string | null) => string {
  const myId = useSaaSAuth().user?.id ?? null;
  const team = useTeamMembers(true);
  return (id) => {
    if (id !== null && id === myId) return words.you;
    return team.data?.find((member) => member.id === id)?.name ?? words.someone;
  };
}
