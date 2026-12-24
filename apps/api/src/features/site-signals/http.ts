/**
 * How site signals are asked for and answered (CR-141): the `signal` and
 * `withoutSignal` query fields of the companies list (a catalog code), and
 * each signal of a company with its label and, when present, its quote. The
 * workspace's own signals (CR-180) are asked for by id and answered beside
 * the catalog's, with the companies not checked for them said so.
 */
import { z } from "@hono/zod-openapi";
import { SITE_SIGNAL_CODES, siteSignalOf } from "@ce/core/site-signals";
import { ownSignalId } from "./own/http/schemas.ts";
import type { OwnSignalRow } from "./own/store.ts";
import type { SignalFilter, SiteSignalRow } from "./store.ts";

const codeSchema = z.enum(SITE_SIGNAL_CODES as [string, ...string[]]);

/** A catalog code, or the id of a signal the workspace defined (CR-180). */
export const anySignalSchema = z.union([codeSchema, ownSignalId]);

/** The query fields that filter a list of companies by site signal. */
export const signalQuery = {
  signal: anySignalSchema.optional().openapi({
    description:
      "Only companies whose latest research saw this site signal (CR-141), such as `google_ads`, or an own signal's id (CR-180).",
  }),
  withoutSignal: anySignalSchema.optional().openapi({
    description:
      "Only companies whose latest research read their pages and did not see this site signal, such as `online_booking`. Companies never researched, or not checked for an own signal yet, are left out.",
  }),
};

export function signalFilterFrom(query: {
  signal?: string | undefined;
  withoutSignal?: string | undefined;
}): SignalFilter {
  return { present: query.signal ?? null, absent: query.withoutSignal ?? null };
}

export const siteSignalSchema = z
  .object({
    code: codeSchema,
    label: z.string().openapi({ description: "What it says: `Has a Google Ads tag`." }),
    present: z.boolean(),
    quotable: z
      .boolean()
      .openapi({ description: "Whether a first email may use it, citing its quote." }),
    quote: z.string().nullable().openapi({
      description:
        "The matched HTML, word for word from the stored page (whitespace folded); null when absent.",
    }),
    sourceUrl: z.string().nullable(),
    pageTitle: z.string().nullable(),
    pagesChecked: z.number().int(),
    rendered: z
      .boolean()
      .openapi({ description: "Whether any page checked was read through a real browser." }),
    observedAt: z.number().int(),
  })
  .openapi("SiteSignal");

export function siteSignalView(row: SiteSignalRow): z.infer<typeof siteSignalSchema> {
  const definition = siteSignalOf(row.code);
  return {
    code: row.code,
    label: row.present ? (definition?.label ?? row.code) : (definition?.absentLabel ?? row.code),
    present: row.present,
    quotable: definition?.quotable ?? false,
    quote: row.snippet,
    sourceUrl: row.sourceUrl,
    pageTitle: row.pageTitle,
    pagesChecked: row.pagesChecked,
    rendered: row.rendered,
    observedAt: row.observedAt,
  };
}

/** What one own signal says of a company: found, looked for and not found, or not looked for yet. */
export const ownSignalSeenSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    status: z.enum(["found", "not_found", "not_checked"]).openapi({
      description:
        "`not_checked`: its research is from before the signal, or before the last change to what it looks for.",
    }),
    inFirstEmails: z.boolean(),
    quote: z.string().nullable().openapi({ description: "The words or tag that matched." }),
    sourceUrl: z.string().nullable(),
    pageTitle: z.string().nullable(),
    pagesChecked: z.number().int(),
    observedAt: z.number().int().nullable(),
  })
  .openapi("OwnSiteSignalSeen");

export function ownSignalSeen(
  signal: OwnSignalRow,
  rows: readonly SiteSignalRow[],
): z.infer<typeof ownSignalSeenSchema> {
  const row = rows.find((each) => each.code === signal.id && each.version === signal.version);
  return {
    id: signal.id,
    name: signal.name,
    status: row === undefined ? "not_checked" : row.present ? "found" : "not_found",
    inFirstEmails: signal.inFirstEmails,
    quote: row?.snippet ?? null,
    sourceUrl: row?.sourceUrl ?? null,
    pageTitle: row?.pageTitle ?? null,
    pagesChecked: row?.pagesChecked ?? 0,
    observedAt: row?.observedAt ?? null,
  };
}
