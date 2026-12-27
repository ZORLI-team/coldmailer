/**
 * The one way a failed request reads (CR-123, UI-9): the screen's title,
 * its own words for the codes it knows (problems.ts), the app-wide words
 * for common codes and those of code-words.json, and otherwise a general line that asks to try again
 * and quote the reference. The API's own English is never shown.
 */
import { Notice } from "@ce/ui";
import { formatDate, formatMoment } from "../../lib/format.ts";
import { t } from "../../messages/index.ts";
import codeWords from "./code-words.json";
import { COMMON, PROBLEMS, say, type ProblemArea, type WordKey } from "./problems.ts";

/** What ApiProblem needs from an error; an ApiError has it. */
export interface ProblemError {
  code: string;
  correlationId: string | null;
  /** Values the words may name, such as `mayJoinAt`; times (`…At`) read as dates, `retryAt` with its time. */
  details?: Readonly<Record<string, unknown>>;
}

/** Every feature names what is gone the same way: `offer.not_found`, `campaign.reference_not_found`. */
const NOT_FOUND = /[._]not_found$/;

function valuesOf(details: Readonly<Record<string, unknown>>): Record<string, string | number> {
  const values: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(details)) {
    if (typeof value === "string") values[name] = value;
    else if (typeof value === "number")
      values[name] =
        name === "retryAt" ? formatMoment(value) : name.endsWith("At") ? formatDate(value) : value;
  }
  return values;
}

/** The screen's (or the app's) words for `code`, those for its `details.reason` first (CR-240), or null for a code nobody explains. */
export function knownProblem(
  code: string,
  area: ProblemArea,
  details: Readonly<Record<string, unknown>> = {},
): string | null {
  const codes: Readonly<Record<string, WordKey>> = PROBLEMS[area].codes;
  const reason = typeof details["reason"] === "string" ? details["reason"] : "";
  const key = codes[`${code}:${reason}`] ?? codes[code] ?? COMMON[code];
  if (key !== undefined) return say(key, valuesOf(details));
  // The codes no screen says differently (CR-226), then anything that is gone.
  if (Object.hasOwn(codeWords, code)) return codeWords[code as keyof typeof codeWords];
  return NOT_FOUND.test(code) ? say("errors.problem.notFound") : null;
}

/** The general line, with the reference to quote when there is one. */
export function genericProblem(correlationId: string | null): string {
  return correlationId === null
    ? say("errors.problem.generic")
    : say("errors.problem.genericReference", { id: correlationId });
}

/** One line for the error: known words, or the general line with its reference. */
export function problemText(error: ProblemError, area: ProblemArea): string {
  return knownProblem(error.code, area, error.details) ?? genericProblem(error.correlationId);
}

export interface ApiProblemProps {
  error: ProblemError | null | undefined;
  /** Which screen's words to use. */
  area: ProblemArea;
  /** A title for this one place, instead of the screen's. */
  title?: string;
}

export function ApiProblem({ error, area, title }: ApiProblemProps) {
  if (error === null || error === undefined) return null;
  const known = knownProblem(error.code, area, error.details);
  return (
    <Notice tone="caution" title={title ?? t(PROBLEMS[area].title)} role="alert">
      {known ?? genericProblem(error.correlationId)}
      {known === null || error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
