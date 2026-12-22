/**
 * The persona agent conversations a person or a workspace holds (CR-069):
 * the words are in each agent's Durable Object storage, outside D1, so the
 * agent's routes record each conversation in `persona_agent_conversations`
 * when a person talks to it, and data rights empty them: a member's when
 * they are deleted (every persona of the workspace, and a new one's, so
 * conversations from before the record are found too), and all of a
 * workspace's when it is archived (`workspace.archived`).
 */
import type { EventEnvelope } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import {
  eq,
  personaAgentConversations,
  personas,
  type Database,
  type ScopedRepository,
} from "@ce/db";
import { workerEnv } from "../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { builderFor, NEW_PERSONA_KEY } from "../../agents/persona-builder/client.ts";
import type { PersonaBuilder } from "../../agents/persona-builder/index.ts";

export const CONVERSATIONS_HANDLER = "data_rights.forget_conversations";

export type BuilderNamespace = DurableObjectNamespace<PersonaBuilder>;

export interface ConversationDeps {
  readonly namespace: () => Promise<BuilderNamespace>;
}

export const workerConversations: ConversationDeps = {
  namespace: async () => (await workerEnv()).PERSONA_BUILDER,
};

/** Records that `userId` talks to the agent about `personaKey` (a persona id or `new`). */
export async function recordConversation(
  db: Database,
  member: { workspaceId: Id<"ws">; userId: string },
  personaKey: string,
): Promise<void> {
  await db.batch([
    db
      .forWorkspace(member.workspaceId)
      .insert(
        personaAgentConversations,
        { userId: member.userId, personaKey },
        { ignoreConflicts: true },
      ),
  ]);
}

interface Conversation {
  readonly userId: string;
  readonly personaKey: string;
}

/** Empties each conversation in its agent; answers how many were emptied. */
async function forget(
  namespace: BuilderNamespace,
  workspaceId: Id<"ws">,
  conversations: readonly Conversation[],
): Promise<number> {
  for (const { userId, personaKey } of conversations) {
    const agent = await builderFor(namespace, workspaceId, userId, personaKey);
    await agent.reset();
  }
  return conversations.length;
}

/** A member's conversations: those recorded, and one per persona of the workspace and `new`. */
async function memberConversations(
  repository: ScopedRepository,
  userId: string,
): Promise<Conversation[]> {
  const [recorded, all] = await Promise.all([
    repository.select(personaAgentConversations, {
      where: eq(personaAgentConversations.userId, userId),
    }),
    repository.select(personas),
  ]);
  const keys = new Set([
    ...recorded.map((row) => row.personaKey),
    ...all.map((row) => row.id),
    NEW_PERSONA_KEY,
  ]);
  return [...keys].map((personaKey) => ({ userId, personaKey }));
}

/** Empties a member's persona agent conversations in the workspace and forgets their records. */
export async function forgetMemberConversations(
  db: Database,
  deps: ConversationDeps,
  member: { workspaceId: Id<"ws">; userId: string },
): Promise<number> {
  const repository = db.forWorkspace(member.workspaceId);
  const conversations = await memberConversations(repository, member.userId);
  const emptied = await forget(await deps.namespace(), member.workspaceId, conversations);
  await db.batch([
    repository.delete(
      personaAgentConversations,
      eq(personaAgentConversations.userId, member.userId),
    ),
  ]);
  return emptied;
}

/** On `workspace.archived`: empties every recorded conversation of the workspace. */
export function conversationForgetter(deps: ConversationDeps = workerConversations): EventHandler {
  return Object.freeze({
    name: CONVERSATIONS_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      if (event.workspaceId === null) return;
      const recorded = await context.repository.select(personaAgentConversations);
      if (recorded.length === 0) return;
      const emptied = await forget(await deps.namespace(), event.workspaceId, recorded);
      context.add(context.repository.delete(personaAgentConversations));
      context.logger.info("persona agent conversations emptied", { conversations: emptied });
    },
  } satisfies EventHandler);
}
