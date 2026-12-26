/**
 * Research done by the workspace's agents (CR-185).
 * The run saves the company's pages, then ends its Workflow with the brief
 * `waiting`: a task may take days, and nothing runs meanwhile. When the
 * task ends, a second instance goes on from its answers (`agentAnswers`)
 * with the steps every run has: signals, fit, contacts, save.
 */
import type { Finding, ResearchVerdicts, TaskAnswers } from "@ce/core/tasks";
import {
  isAsked,
  isReliable,
  COMPANY_NAME,
  FINDINGS,
  findingsIn,
  MUST_HAVE,
  RESEARCH_COMPANY,
  SIGNAL,
  TIME_ZONE,
  verdictsOf,
  type ResearchAsks,
} from "@ce/core/tasks";
import {
  RESEARCH_BRIEF_MAX_CHARACTERS,
  RESEARCH_EVIDENCE_MAX,
  RESEARCH_THIN_TEXT_MIN_CHARACTERS,
} from "@ce/core/constants";
import type { ResearchFacts, ResearchPage } from "@ce/db";
import { snippetOf, type KeptEvidence, type SourcePage } from "./extract/evidence.ts";
import type { Extraction } from "./extract/pages.ts";
import { sha256Hex } from "../../platform/digest.ts";

/** Who wrote the brief, as its row keeps it: an agent, and the version of the task type it followed. */
export const AGENT_PROVIDER = "agent";
/** Instead of an agent's name, when a person filled the answers in. */
export const BY_PERSON = "person";
export const agentVersion = (typeVersion: number) => `${RESEARCH_COMPANY}.v${String(typeVersion)}`;

const text = (answers: TaskAnswers, name: string): string | null => {
  const answer = answers[name];
  return isReliable(answer) && typeof answer.value === "string" ? answer.value : null;
};

const list = (answers: TaskAnswers, name: string): string[] => {
  const answer = answers[name];
  return isReliable(answer) && Array.isArray(answer.value)
    ? answer.value.filter((each): each is string => typeof each === "string")
    : [];
};

/** The fields of the brief itself. */
const BRIEF_FIELDS = [
  "summary",
  "what_they_do",
  "who_they_serve",
  "team_size",
  "locations",
  "hiring",
  "tools",
  "signals",
] as const;

const KNOWN: ReadonlySet<string> = new Set([
  ...BRIEF_FIELDS,
  "people",
  COMPANY_NAME.name,
  TIME_ZONE.name,
  FINDINGS.name,
]);

/** The answers to the questions the workspace added to the type. */
function ownAnswers(answers: TaskAnswers): NonNullable<ResearchFacts["answers"]> {
  return Object.entries(answers).flatMap(([name, answer]) =>
    KNOWN.has(name) || isAsked(name) || !isReliable(answer) || answer.value === null
      ? []
      : [
          {
            name,
            value: typeof answer.value === "string" ? answer.value : JSON.stringify(answer.value),
            url: answer.sourceUrl,
          },
        ],
  );
}

const supportsOf = (name: string): string =>
  name.startsWith(`${SIGNAL}_`) ? "signals" : isAsked(name) ? MUST_HAVE : name;
const FIRST: readonly string[] = ["signals", MUST_HAVE];

/** What evidence for a collected fact supports: `finding:what_changed`. */
const findingSupport = (topic: string) => `finding:${topic}`;

interface Quoted {
  readonly supports: string;
  readonly quote: string;
  readonly sourceUrl: string;
  readonly fact?: string;
  readonly happenedOn?: string | null;
}

/** Every answer whose words were found on their page, or that a person copied from it (CR-221). */
const quotedAnswers = (answers: TaskAnswers, byPerson: boolean): Quoted[] =>
  Object.entries(answers).flatMap(([name, { quote, sourceUrl, checked, value }]) =>
    // What is not so, or was not found on a page, backs nothing.
    !(checked === true || (byPerson && checked === null)) ||
    quote === null ||
    sourceUrl === null ||
    value === false
      ? []
      : [{ supports: supportsOf(name), quote, sourceUrl }],
  );

const quotedFindings = (findings: readonly Finding[]): Quoted[] =>
  findings.flatMap(({ seen, checked, quote, page, topic, fact, date }) =>
    seen && checked === true && quote !== null && page !== null
      ? [{ supports: findingSupport(topic), quote, sourceUrl: page, fact, happenedOn: date }]
      : [],
  );

/** The persona's own rules first, then the collected facts, then the rest of the form. */
function placeOf({ supports, fact }: Quoted): number {
  const at = FIRST.indexOf(supports);
  if (at !== -1) return at;
  return fact === undefined ? FIRST.length + 1 : FIRST.length;
}

/** The quotes found on their pages, best first; the first email may start from any of them. */
function evidenceIn(
  answers: TaskAnswers,
  findings: readonly Finding[],
  byPerson: boolean,
  sources: readonly SourcePage[],
  now: number,
): KeptEvidence[] {
  const byUrl = new Map(sources.map((source) => [source.url, source]));
  const seen = new Set<string>();
  return [...quotedAnswers(answers, byPerson), ...quotedFindings(findings)]
    .toSorted((one, other) => placeOf(one) - placeOf(other))
    .flatMap(({ supports, quote, sourceUrl, fact = null, happenedOn = null }) => {
      const snippet = snippetOf(quote);
      if (snippet === "" || seen.has(snippet)) return [];
      seen.add(snippet);
      const page = byUrl.get(sourceUrl);
      return [
        {
          sourceUrl,
          pageTitle: page?.title ?? null,
          snippet,
          supports,
          fact,
          happenedOn,
          capturedAt: page?.fetchedAt ?? now,
          // A page outside the run's own is not stored.
          pageHash: page?.hash ?? "",
        },
      ];
    })
    .slice(0, RESEARCH_EVIDENCE_MAX)
    .map((item, at) => ({ ...item, rank: at + 1 }));
}

const ruleQuotes = (answers: ResearchVerdicts["ruledOut"]) =>
  answers.map(({ rule, answer, quote }) => ({
    rule,
    // A person's own answer needs no quote.
    quote: answer === true ? (quote ?? "a person says so") : null,
  }));

export interface AgentResearch {
  readonly asks: ResearchAsks;
  readonly answers: TaskAnswers;
  readonly agent: string;
  readonly typeVersion: number;
  /** Why a person turned the company down, or null. */
  readonly turnedDown: string | null;
}

/** What research found, from an agent's checked answers. */
export async function extractionFrom(
  { asks, answers, agent, typeVersion, turnedDown }: AgentResearch,
  sources: readonly SourcePage[],
  pages: readonly ResearchPage[],
  now: number,
): Promise<Extraction> {
  const verdicts = verdictsOf(asks, answers);
  const findings = findingsIn(answers);
  const evidence = evidenceIn(answers, findings, agent === BY_PERSON, sources, now);
  const words = sources.reduce((total, source) => total + source.text.length, 0);
  const own = ownAnswers(answers);
  return {
    brief: (text(answers, "summary") ?? "").slice(0, RESEARCH_BRIEF_MAX_CHARACTERS),
    facts: {
      whatTheyDo: text(answers, "what_they_do"),
      whoTheyServe: text(answers, "who_they_serve"),
      teamSize: text(answers, "team_size"),
      locations: list(answers, "locations"),
      hiring: list(answers, "hiring"),
      tools: list(answers, "tools"),
      signals: verdicts.signals.filter(({ answer }) => answer === true).map(({ rule }) => rule),
      disqualifiers: ruleQuotes(verdicts.ruledOut),
      mustHaves: verdicts.mustHaves.map((each) => ({ ...each })),
      ...(own.length === 0 ? {} : { answers: own }),
      ...(findings.length === 0 ? {} : { findings }),
    },
    readHash: await sha256Hex(JSON.stringify([verdicts, turnedDown])),
    evidence,
    pages: [...pages],
    model: agent,
    provider: AGENT_PROVIDER,
    promptVersion: agentVersion(typeVersion),
    thinReason:
      evidence.length > 0
        ? null
        : words < RESEARCH_THIN_TEXT_MIN_CHARACTERS
          ? "little_text"
          : "no_evidence",
  };
}
