/**
 * The persona agent's `read_pages` tool (AC-F034-3): pages read through
 * Browser Run's `content` quick action on the Worker's `BROWSER` binding,
 * reduced to their words (the offer agent's `pageText`: no scripts, styles,
 * markup or comments) and passed to the model as untrusted data.
 *
 * Which pages (CL-SEC-04, CL-SEC-06): public https addresses only (the
 * offer agent's `isReadableAddress`), on a site the person named in their
 * own messages or the offer's own site, at most
 * PERSONA_AGENT_PAGES_PER_MESSAGE per message. An address a page or the
 * model came up with on another site is never read, and a page whose
 * redirects end anywhere else is dropped. Without a `BROWSER` binding
 * (local development, `wrangler dev`) the Worker's own `fetch` reads the
 * page the way the offer agent does. Nothing of a page is stored.
 */
import {
  PERSONA_AGENT_PAGE_MAX_CHARACTERS,
  PERSONA_AGENT_PAGE_TEXT_MAX_CHARACTERS,
  PERSONA_AGENT_PAGE_TIMEOUT_SECONDS,
  PERSONA_AGENT_PAGES_PER_MESSAGE,
} from "@ce/core/constants";
import { z } from "zod";
import type { PageFetch } from "../../../features/offers/index.ts";
import { isReadableAddress } from "../../../features/offers/page/address.ts";
import { readProductPage } from "../../../features/offers/page/read.ts";
import { pageText } from "../../../features/offers/page/text.ts";

const MS_PER_SECOND = 1000;
const HOST = /^(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(?=[/:?#\s]|$)/i;
const TOKEN = /\S+/g;

export interface ReadPage {
  readonly url: string;
  readonly title: string | null;
  readonly text: string;
}

export interface ReadOutcome {
  /** The address asked for. */
  readonly url: string;
  /** The page, or null when it could not be read. */
  readonly page: ReadPage | null;
}

/** Reads one page; throws when it cannot. */
export type PageReader = (url: URL) => Promise<ReadPage>;

/** The part of the `BROWSER` binding the tool uses (Browser Run quick actions). */
export interface BrowserQuickActions {
  quickAction(action: "content", options: BrowserRunContentOptions): Promise<Response>;
}

const contentAnswer = z.object({
  success: z.literal(true),
  result: z.string(),
  meta: z
    .object({
      status: z.number().int().optional(),
      title: z.string().optional(),
      finalUrl: z.string().optional(),
    })
    .optional(),
});

const bare = (host: string) =>
  host
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");

/** The site names in a person's message: full addresses and bare names like `invoicebot.example`. */
export function sitesIn(text: string): string[] {
  const sites = new Set<string>();
  for (const token of text.match(TOKEN) ?? []) {
    const host = HOST.exec(token.replace(/^[(<"']+/, "").replace(/[.,;:!?)\]>"']+$/, ""))?.[1];
    if (host !== undefined) sites.add(bare(host));
  }
  return [...sites];
}

function onSite(url: URL, sites: ReadonlySet<string>): boolean {
  const host = bare(url.hostname);
  for (const site of sites) if (host === site || host.endsWith(`.${site}`)) return true;
  return false;
}

/** The addresses the model asked for that the tool may read, at most PERSONA_AGENT_PAGES_PER_MESSAGE. */
export function pagesToRead(asked: readonly string[], sites: ReadonlySet<string>): URL[] {
  const picked = new Map<string, URL>();
  for (const address of asked) {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      continue;
    }
    url.hash = "";
    if (!isReadableAddress(url) || !onSite(url, sites)) continue;
    picked.set(url.href, url);
    if (picked.size >= PERSONA_AGENT_PAGES_PER_MESSAGE) break;
  }
  return [...picked.values()];
}

function words(url: string, html: string, title: string | null): ReadPage {
  const text = pageText(html.slice(0, PERSONA_AGENT_PAGE_MAX_CHARACTERS));
  return {
    url,
    title: text.title ?? title,
    text: text.text.slice(0, PERSONA_AGENT_PAGE_TEXT_MAX_CHARACTERS),
  };
}

/** Reads pages through Browser Run (the `BROWSER` binding's `content` quick action). */
export function browserRunReader(browser: BrowserQuickActions): PageReader {
  return async (url) => {
    const response = await browser.quickAction("content", {
      url: url.href,
      gotoOptions: { timeout: PERSONA_AGENT_PAGE_TIMEOUT_SECONDS * MS_PER_SECOND },
      rejectResourceTypes: ["image", "media", "font", "stylesheet"],
    });
    if (!response.ok) throw new Error(`Browser Run answered ${String(response.status)}`);
    const answer = contentAnswer.parse(await response.json());
    const status = answer.meta?.status;
    if (status !== undefined && (status < 200 || status >= 300))
      throw new Error(`The page answered ${String(status)}`);
    const final = new URL(answer.meta?.finalUrl ?? url.href);
    if (!isReadableAddress(final) || bare(final.hostname) !== bare(url.hostname))
      throw new Error("The page moved to another site");
    const title = answer.meta?.title ?? "";
    return words(final.href, answer.result, title.trim() === "" ? null : title);
  };
}

/** Reads pages with the Worker's own `fetch`, as the offer agent does (no `BROWSER` binding). */
export function fetchReader(fetchPage: PageFetch): PageReader {
  return async (url) => {
    const page = await readProductPage(fetchPage, url.href);
    return {
      url: page.url,
      title: page.title,
      text: page.text.slice(0, PERSONA_AGENT_PAGE_TEXT_MAX_CHARACTERS),
    };
  };
}

/** Reads each page; one that cannot be read is said so, and the others still count. */
export async function readPages(reader: PageReader, urls: readonly URL[]): Promise<ReadOutcome[]> {
  return await Promise.all(
    urls.map(async (url) => {
      try {
        return { url: url.href, page: await reader(url) };
      } catch {
        return { url: url.href, page: null };
      }
    }),
  );
}
