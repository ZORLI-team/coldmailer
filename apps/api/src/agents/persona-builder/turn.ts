/**
 * One turn of the persona agent (AC-F034-3): the person's message, then the
 * model through the model runner (task `research`, prompt
 * `personas.builder.v1`, CL-AI-01, CL-AI-02). The first call may ask for
 * pages (`read_pages`) and change the draft (`update_draft`); when it asks
 * for pages the tool may read, they are read and a second call, which has
 * the pages quoted as untrusted data and no tool to read more (CL-AI-04),
 * gives the reply and its changes. Answers are validated by the runner
 * (asked again once, then failed: CL-AI-03). The conversation keeps the
 * person's words and the agent's replies, never a page's text.
 */
import { PERSONA_AGENT_HISTORY_MESSAGES, PERSONA_AGENT_MESSAGES_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { ModelMessage } from "@ce/core/models";
import type { ModelRunner } from "../../features/models/index.ts";
import type { BuilderDraft, BuilderState, ChatMessage, OfferBrief } from "./model.ts";
import {
  PERSONA_BUILDER_AFTER_PAGES_SYSTEM,
  PERSONA_BUILDER_PROMPT_VERSION,
  PERSONA_BUILDER_SYSTEM,
  pagesMessage,
  personaBuilderUserMessage,
} from "./prompts/persona-builder-v1.ts";
import { pagesToRead, readPages, sitesIn, type PageReader } from "./tools/read-pages.ts";
import { afterPagesAnswerSchema, applyChanges, firstAnswerSchema } from "./tools/update-draft.ts";

export interface TurnTools {
  readonly runner: ModelRunner;
  readonly reader: PageReader;
  readonly now: () => number;
}

export interface TurnInput {
  readonly workspaceId: Id<"ws">;
  readonly userId: string;
  readonly correlationId: string;
  readonly text: string;
  /** The persona as the editor holds it now. */
  readonly draft: BuilderDraft;
  readonly offer: OfferBrief | null;
}

/** The newest PERSONA_AGENT_MESSAGES_MAX messages. */
const kept = (messages: readonly ChatMessage[]) =>
  messages.slice(Math.max(0, messages.length - PERSONA_AGENT_MESSAGES_MAX));

function history(messages: readonly ChatMessage[]): ModelMessage[] {
  return messages
    .slice(Math.max(0, messages.length - PERSONA_AGENT_HISTORY_MESSAGES))
    .map((message) => ({
      role: message.from === "person" ? "user" : "assistant",
      content: message.text,
    }));
}

/** The sites the agent may read: the ones the person named, and the offer's own. */
function sitesOf(messages: readonly ChatMessage[], offer: OfferBrief | null): Set<string> {
  const sites = new Set<string>();
  for (const message of messages)
    if (message.from === "person") for (const site of sitesIn(message.text)) sites.add(site);
  if (offer !== null && offer.productUrl !== null)
    for (const site of sitesIn(offer.productUrl)) sites.add(site);
  return sites;
}

/** Runs one turn on `state`; answers the state after it. */
export async function runTurn(
  tools: TurnTools,
  state: BuilderState,
  input: TurnInput,
): Promise<BuilderState> {
  const call = {
    workspaceId: input.workspaceId,
    task: "research",
    promptVersion: PERSONA_BUILDER_PROMPT_VERSION,
    scope: { memberId: input.userId },
    actor: input.userId,
    correlationId: input.correlationId,
  } as const;
  const said: ChatMessage = {
    number: state.next,
    from: "person",
    text: input.text,
    at: tools.now(),
    pages: [],
    changed: [],
  };
  const conversation: ModelMessage[] = [
    ...history(state.messages),
    { role: "user", content: personaBuilderUserMessage(input.text, input.draft, input.offer) },
  ];
  const first = await tools.runner.structured(call, {
    messages: [{ role: "system", content: PERSONA_BUILDER_SYSTEM }, ...conversation],
    schemaName: "persona_agent_turn",
    schema: firstAnswerSchema,
  });
  let { draft, changed } = applyChanges(input.draft, first.value.changes);
  let reply = first.value.reply;
  const urls = pagesToRead(first.value.read, sitesOf([...state.messages, said], input.offer));
  const outcomes = urls.length === 0 ? [] : await readPages(tools.reader, urls);
  if (outcomes.length > 0) {
    const second = await tools.runner.structured(call, {
      messages: [
        { role: "system", content: PERSONA_BUILDER_AFTER_PAGES_SYSTEM },
        ...conversation,
        { role: "assistant", content: first.value.reply },
        { role: "user", content: pagesMessage(outcomes) },
      ],
      schemaName: "persona_agent_answer",
      schema: afterPagesAnswerSchema,
    });
    const after = applyChanges(draft, second.value.changes);
    draft = after.draft;
    changed = [...new Set([...changed, ...after.changed])];
    reply = second.value.reply;
  }
  const answered: ChatMessage = {
    number: state.next + 1,
    from: "agent",
    text: reply,
    at: tools.now(),
    pages: outcomes.flatMap((outcome) =>
      outcome.page === null ? [] : [{ url: outcome.page.url, title: outcome.page.title }],
    ),
    changed,
  };
  return {
    messages: kept([...state.messages, said, answered]),
    draft,
    next: state.next + 2,
  };
}
