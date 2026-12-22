/**
 * The persona agent's routes' context for one request: the signed-in
 * member, the database, the request's correlation id, and the agent for
 * this person and persona. Reading the conversation needs
 * `resources.read`; talking to the agent and starting over need
 * `offers.update`, the key for "Edit offers and personas" (as personas).
 */
import { AppError, CORE_ERRORS, findErrorCode } from "@ce/core/errors";
import type { Context } from "hono";
import { workerEnv } from "../../../config/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { personaDefinition } from "../../../features/personas/index.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { builderFor, NEW_PERSONA_KEY, type SendResult } from "../client.ts";
import type { BuilderState } from "../model.ts";

export const RESOURCES_READ = "resources.read";
export const PERSONAS_UPDATE = "offers.update";

/** The agents' binding, read where the Worker runs (not where the OpenAPI file is written). */
async function agents() {
  const env = await workerEnv();
  return env.PERSONA_BUILDER;
}

/** The member and the agent for the persona `key` (404 when they may not see that persona). */
export async function agentOf(c: Context<AppEnv>, key: string) {
  const member = await signedInUser(c);
  const db = createEventRuntime(c.env).db;
  const saved = key === NEW_PERSONA_KEY ? null : await personaDefinition(db, member, key);
  const agent = await builderFor(await agents(), member.workspaceId, member.userId, key);
  return { member, db, agent, saved, correlationId: c.get("correlationId") };
}

/** The conversation from a turn, or the error it failed with. */
export function conversationOf(result: SendResult): BuilderState {
  if (result.ok) return result.conversation;
  throw new AppError(findErrorCode(result.code) ?? CORE_ERRORS.unexpected, {
    details: { ...result.details },
  });
}

/** The conversation as the API answers it. */
export function conversationView(state: BuilderState) {
  return {
    messages: state.messages.map((message) => ({
      ...message,
      pages: message.pages.map((page) => ({ ...page })),
      changed: [...message.changed],
    })),
    draft: state.draft === null ? null : structuredClone(state.draft),
  };
}
