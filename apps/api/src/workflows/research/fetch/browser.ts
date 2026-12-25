/**
 * Reading one company page through Browser Run (the `BROWSER` binding's
 * `content` quick action), research's fallback when the Worker's `fetch`
 * gets too little text (a page drawn by scripts) or no page (AC-F037-1).
 * The page must end on the company's site and be allowed by its
 * robots.txt; a refusal is told apart as with `fetch`. Never throws.
 */
import { RESEARCH_PAGE_MAX_BYTES, RESEARCH_PAGE_TIMEOUT_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";
import type { PageRead } from "./read.ts";
import type { Robots } from "./robots.ts";
import { onSite, pageAddress, robotsPath } from "./site.ts";

const REFUSALS = new Set([401, 403, 429, 451]);

/** The part of the `BROWSER` binding research uses (Browser Run quick actions). */
export interface BrowserQuickActions {
  quickAction(action: "content", options: BrowserRunContentOptions): Promise<Response>;
}

const contentAnswer = z.object({
  success: z.literal(true),
  result: z.string(),
  meta: z
    .object({ status: z.number().int().optional(), finalUrl: z.string().optional() })
    .optional(),
});

export async function browserPage(
  browser: BrowserQuickActions,
  url: URL,
  domain: string,
  robots: Robots,
): Promise<PageRead> {
  try {
    const response = await browser.quickAction("content", {
      url: url.href,
      gotoOptions: { timeout: RESEARCH_PAGE_TIMEOUT_SECONDS * MS_PER_SECOND },
      rejectResourceTypes: ["image", "media", "font", "stylesheet"],
    });
    if (!response.ok) return { kind: "failed", reason: `browser_${String(response.status)}` };
    const answer = contentAnswer.safeParse(await response.json());
    if (!answer.success) return { kind: "failed", reason: "browser_answer" };
    const status = answer.data.meta?.status;
    if (status !== undefined && REFUSALS.has(status)) return { kind: "blocked", status };
    if (status !== undefined && (status < 200 || status >= 300))
      return { kind: "failed", reason: `status_${String(status)}` };
    const final = new URL(answer.data.meta?.finalUrl ?? url.href);
    if (!onSite(final, domain)) return { kind: "failed", reason: "left_site" };
    if (!robots.allows(robotsPath(final))) return { kind: "disallowed" };
    return {
      kind: "page",
      url: pageAddress(final),
      html: answer.data.result.slice(0, RESEARCH_PAGE_MAX_BYTES),
    };
  } catch {
    return { kind: "failed", reason: "browser_network" };
  }
}
