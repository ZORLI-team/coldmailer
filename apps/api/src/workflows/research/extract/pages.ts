/** The saved pages of a run, as their stored copies in R2 have them, and what research found on them. */
import type { ResearchFacts, ResearchPage } from "@ce/db";
import { pageText } from "../../../features/offers/page/text.ts";
import type { PageCache } from "../fetch/cache.ts";
import type { KeptEvidence, SourcePage } from "./evidence.ts";

export interface Extraction {
  readonly brief: string;
  readonly facts: ResearchFacts;
  readonly evidence: readonly KeptEvidence[];
  /** The pages as the stored copies the quotes were checked against. */
  readonly pages: readonly ResearchPage[];
  readonly model: string;
  readonly provider: string;
  readonly promptVersion: string;
  /** SHA-256 of what the answers decided (CR-178). */
  readonly readHash: string;
  readonly thinReason: "little_text" | "no_evidence" | null;
}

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
