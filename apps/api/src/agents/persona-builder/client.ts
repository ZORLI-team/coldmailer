/**
 * Reaching a persona agent: one agent (a Durable Object on the Agents SDK)
 * per person, workspace and persona, or per person and workspace for a new
 * persona, so a conversation is its person's alone. The binding is
 * `PERSONA_BUILDER` in apps/api/wrangler.jsonc. What crosses to the agent
 * is parsed there (CL-CODE-04); what comes back is its conversation, or a
 * failure named by its error code.
 */
import {
  PERSONA_AGENT_MESSAGE_MAX_CHARACTERS,
  PERSONA_LIST_ITEMS_MAX,
  PERSONA_TEXT_MAX_CHARACTERS,
} from "@ce/core/constants";
import type { ErrorDetails } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { z } from "zod";
import type { PersonaBuilder } from "./index.ts";
import { builderDraftSchema, type BuilderState } from "./model.ts";

/** A persona's id, or `new` for a persona not saved yet. */
export type BuilderKey = string;
export const NEW_PERSONA_KEY = "new";

export function builderName(workspaceId: Id<"ws">, userId: string, key: BuilderKey): string {
  return `${workspaceId}:${userId}:${key}`;
}

export async function builderFor(
  namespace: DurableObjectNamespace<PersonaBuilder>,
  workspaceId: Id<"ws">,
  userId: string,
  key: BuilderKey,
): Promise<DurableObjectStub<PersonaBuilder>> {
  // Loaded where the Worker runs, not where the OpenAPI file is written.
  const { getAgentByName } = await import("agents");
  return await getAgentByName(namespace, builderName(workspaceId, userId, key));
}

const offerText = z.string().max(PERSONA_AGENT_MESSAGE_MAX_CHARACTERS);

export const sendInputSchema = z.strictObject({
  workspaceId: z.custom<Id<"ws">>((value) => typeof value === "string" && value.startsWith("ws_")),
  userId: z.string().min(1),
  correlationId: z.string().min(1),
  text: z.string().trim().min(1).max(PERSONA_AGENT_MESSAGE_MAX_CHARACTERS),
  draft: builderDraftSchema,
  offer: z
    .strictObject({
      name: offerText,
      oneLiner: offerText,
      productUrl: z
        .string()
        .max(PERSONA_TEXT_MAX_CHARACTERS * 2)
        .nullable(),
      valueProps: z.array(offerText).max(PERSONA_LIST_ITEMS_MAX),
    })
    .nullable(),
});
export type SendInput = z.input<typeof sendInputSchema>;

/** A turn's outcome across the RPC boundary: the conversation, or the code of what failed. */
export type SendResult =
  | { readonly ok: true; readonly conversation: BuilderState }
  | { readonly ok: false; readonly code: string; readonly details: ErrorDetails };
