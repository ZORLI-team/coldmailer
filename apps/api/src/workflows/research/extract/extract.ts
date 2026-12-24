/**
 * The extraction step's work (AC-F037-2, AC-F037-3): the text of each page
 * read, taken from the stored copy in R2 (so every kept quote is checked
 * against the stored page), quoted to the model with the persona's focus,
 * the answer validated (asked again once, then failed: CL-AI-03), the
 * quotes verified and ranked, and the research marked thin when the pages
 * hold too little text or no quote could be verified (AC-F037-4). A model
 * that cannot answer (invalid twice, not configured, spend cap) ends the
 * run as `model_failed`; anything retryable is thrown for the Workflow. The
 * model is asked at temperature 0, so the same pages read the same (CR-178).
 */
import {
  RESEARCH_PAGE_TEXT_MAX_CHARACTERS,
  RESEARCH_THIN_TEXT_MIN_CHARACTERS,
} from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import type { ResearchFacts, ResearchPage } from "@ce/db";
import type { ModelRunner } from "../../../features/models/index.ts";
import { pageText } from "../../../features/offers/page/text.ts";
import { sha256Hex, type PageCache } from "../fetch/cache.ts";
import {
  extractUserMessage,
  RESEARCH_EXTRACT_PROMPT_VERSION,
  RESEARCH_EXTRACT_SYSTEM,
  type ExtractFocus,
} from "../prompts/extract-v3.ts";
import type { ResearchRunParams } from "../params.ts";
import {
  mustHavesIn,
  ruledOutBy,
  verifiedEvidence,
  type KeptEvidence,
  type SourcePage,
} from "./evidence.ts";
import { extractionSchema, factsOf } from "./schema.ts";

export interface Extraction {
  readonly brief: string;
  readonly facts: ResearchFacts;
  readonly evidence: readonly KeptEvidence[];
  /** The pages as the stored copies the quotes were checked against. */
  readonly pages: readonly ResearchPage[];
  readonly model: string;
  readonly provider: string;
  readonly promptVersion: string;
  /** SHA-256 of the message the model read (CR-178); missing in a run started before it. */
  readonly readHash?: string;
  readonly thinReason: "little_text" | "no_evidence" | null;
}

export type ExtractOutcome =
  | { readonly kind: "extracted"; readonly extraction: Extraction }
  | { readonly kind: "model_failed"; readonly code: string };

/** The stored copy of each page read, numbered from 1. */
export async function sourcePages(
  cache: Pick<PageCache, "stored">,
  pages: readonly ResearchPage[],
): Promise<{ sources: SourcePage[]; pages: ResearchPage[] }> {
  const sources: SourcePage[] = [];
  const records: ResearchPage[] = [];
  for (const page of pages) {
    const stored = page.outcome === "read" ? await cache.stored(page.address) : null;
    if (stored === null) {
      records.push(page.outcome === "read" ? { ...page, outcome: "failed", via: "none" } : page);
      continue;
    }
    const text = pageText(stored.html);
    sources.push({
      number: sources.length + 1,
      url: stored.url,
      title: text.title,
      text: text.text,
      hash: stored.hash,
      fetchedAt: stored.fetchedAt,
    });
    records.push({ ...page, url: stored.url, hash: stored.hash, fetchedAt: stored.fetchedAt });
  }
  return { sources, pages: records };
}

export async function extract(
  runner: ModelRunner,
  params: ResearchRunParams,
  focus: ExtractFocus,
  sources: readonly SourcePage[],
  pages: readonly ResearchPage[],
): Promise<ExtractOutcome> {
  const message = extractUserMessage(
    focus,
    sources.map((source) => ({
      ...source,
      text: source.text.slice(0, RESEARCH_PAGE_TEXT_MAX_CHARACTERS),
    })),
  );
  let answer;
  try {
    answer = await runner.structured(
      {
        workspaceId: params.workspaceId,
        task: "research",
        promptVersion: RESEARCH_EXTRACT_PROMPT_VERSION,
        scope: params.actor === null ? {} : { memberId: params.actor },
        actor: params.actor,
        correlationId: params.correlationId,
      },
      {
        messages: [
          { role: "system", content: RESEARCH_EXTRACT_SYSTEM },
          {
            role: "user",
            content: message,
          },
        ],
        schemaName: "research_extraction",
        schema: extractionSchema,
        temperature: 0,
      },
    );
  } catch (error) {
    if (isAppError(error) && error.kind === "permanent")
      return { kind: "model_failed", code: error.code };
    throw error;
  }
  const evidence = verifiedEvidence(answer.value, sources, [
    ...focus.signals,
    ...focus.keywords,
    ...focus.pains,
  ]);
  const mustHaves = focus.mustHaves ?? [];
  const text = sources.reduce((total, source) => total + source.text.length, 0);
  return {
    kind: "extracted",
    extraction: {
      brief: answer.value.summary,
      facts: {
        ...factsOf(answer.value),
        disqualifiers: ruledOutBy(answer.value, sources, focus.disqualifiers ?? []),
        ...(mustHaves.length === 0
          ? {}
          : { mustHaves: mustHavesIn(answer.value, sources, mustHaves) }),
      },
      readHash: await sha256Hex(message),
      evidence,
      pages: [...pages],
      model: answer.model,
      provider: answer.provider,
      promptVersion: RESEARCH_EXTRACT_PROMPT_VERSION,
      thinReason:
        text < RESEARCH_THIN_TEXT_MIN_CHARACTERS
          ? "little_text"
          : evidence.length === 0
            ? "no_evidence"
            : null,
    },
  };
}
