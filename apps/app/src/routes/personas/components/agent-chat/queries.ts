/**
 * The persona agent's data (AC-F034-3): the person's conversation with the
 * agent about a persona (or `new`), sending it a message with the persona
 * as the editor holds it, and starting over. Each answer replaces the
 * conversation in the cache.
 */
import {
  apiQueryKey,
  useGetPersonaAgent,
  useResetPersonaAgent,
  useSendPersonaAgentMessage,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type Conversation = Schemas.PersonaAgentConversation;
export type ChatMessage = Schemas.PersonaAgentChatMessage;
export type AgentDraft = NonNullable<Conversation["draft"]>;

export function useAgentConversation(key: string) {
  const chosen = useSaaSWorkspaces().currentWorkspace !== null;
  return useGetPersonaAgent({ path: { id: key } }, { enabled: chosen });
}

export function useAgentChanges(key: string) {
  const queryClient = useQueryClient();
  const keep = (conversation: Conversation) => {
    queryClient.setQueryData(apiQueryKey("getPersonaAgent", { path: { id: key } }), conversation);
  };
  return {
    send: useSendPersonaAgentMessage({ onSuccess: keep }),
    reset: useResetPersonaAgent({ onSuccess: keep }),
  };
}
