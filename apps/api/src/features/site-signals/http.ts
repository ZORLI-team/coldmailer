/**
 * How site signals are asked for and answered (CR-141): the `signal` and
 * `withoutSignal` query fields of the companies list (a catalog code), and
 * each signal of a company with its label and, when present, its quote.
 */
import { z } from "@hono/zod-openapi";
import { SITE_SIGNAL_CODES, siteSignalOf } from "@ce/core/site-signals";
import type { SignalFilter, SiteSignalRow } from "./store.ts";

const codeSchema = z.enum(SITE_SIGNAL_CODES as [string, ...string[]]);

/** The query fields that filter a list of companies by site signal. */
export const signalQuery = {
  signal: codeSchema.optional().openapi({
    description:
      "Only companies whose latest research saw this site signal (CR-141), such as `google_ads`.",
  }),
  withoutSignal: codeSchema.optional().openapi({
    description:
      "Only companies whose latest research read their pages and did not see this site signal, such as `online_booking`. Companies never researched are left out.",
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
    label: z.string().openapi({ description: "What it says: `Runs Google Ads`." }),
    present: z.boolean(),
    quotable: z
      .boolean()
      .openapi({ description: "Whether a first email may open with it, citing its quote." }),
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
