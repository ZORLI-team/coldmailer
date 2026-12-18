/**
 * What the persona agent keeps (AC-F034-3): the conversation with one
 * person about one persona (or a new one), and the persona draft its
 * `update_draft` tool last wrote. Messages are numbered within the
 * conversation; each agent message says which pages it read and which
 * parts of the draft it changed. Nothing here is a saved persona: a person
 * saves the draft as a version from the editor.
 */
import { z } from "@hono/zod-openapi";
import { personaInputSchema } from "../../features/personas/http/schemas.ts";
import { NAME_MAX_CHARACTERS } from "@ce/core/constants";

/**
 * The persona draft, in the shape the personas API takes (`PersonaInput`),
 * except that its name may still be blank: a new persona's chat often
 * starts before it has one.
 */
export const builderDraftSchema = z
  .strictObject({
    ...personaInputSchema.shape,
    name: z.string().trim().max(NAME_MAX_CHARACTERS),
  })
  .openapi("PersonaAgentDraftInput");
export type BuilderDraft = z.output<typeof builderDraftSchema>;

/** The parts of a draft the agent may change, named as the API names them. */
export const DRAFT_PARTS = Object.freeze([
  "name",
  "titles",
  "seniority",
  "companies",
  "signals",
  "keywords",
  "negatives",
  "pains",
  "disqualifiers",
  "research",
] as const);
export type DraftPart = (typeof DRAFT_PARTS)[number];

export interface PageRead {
  /** Where the page was read, after redirects. */
  readonly url: string;
  readonly title: string | null;
}

export interface ChatMessage {
  /** 1, 2, 3 and on within the conversation. */
  readonly number: number;
  readonly from: "person" | "agent";
  readonly text: string;
  readonly at: number;
  /** The pages the agent read for this answer (agent messages only). */
  readonly pages: readonly PageRead[];
  /** The parts of the draft this answer changed (agent messages only). */
  readonly changed: readonly DraftPart[];
}

export interface BuilderState {
  readonly messages: readonly ChatMessage[];
  /** The draft as the agent last left it, or null before its first answer. */
  readonly draft: BuilderDraft | null;
  /** The number the next message takes. */
  readonly next: number;
}

export const EMPTY_STATE: BuilderState = Object.freeze({ messages: [], draft: null, next: 1 });

/** The offer the persona is for, as the agent is told it (the workspace's own words). */
export interface OfferBrief {
  readonly name: string;
  readonly oneLiner: string;
  readonly productUrl: string | null;
  readonly valueProps: readonly string[];
}
