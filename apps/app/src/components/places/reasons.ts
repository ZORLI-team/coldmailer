/**
 * Why a person or a company stands where it does (CR-204), in one line. The
 * API names the reason as a code. A code this app does not know yet shows
 * the stage alone.
 */
import type { Schemas } from "@ce/client";
import { formatDate } from "../../lib/format.ts";
import { PAUSE_REASON, STOP_REASON } from "../../routes/sequences/components/labels.ts";
import { sqw, type SequencesWord } from "../../routes/sequences/components/messages.ts";
import { momentForBoth } from "../time-zone/their-time.ts";
import { isPlacesWord, plw } from "./messages.ts";
import type { CompanyStage } from "./stages.ts";

export type PersonPlace = Schemas.PersonPlace;
export type CompanyPlace = Schemas.CompanySummary["place"];

function worded(key: string): string | null {
  return isPlacesWord(key) ? plw(key) : null;
}

function sequenceWord(
  words: Readonly<Record<string, SequencesWord>>,
  reason: string | null,
): string | null {
  const word = reason === null ? undefined : words[reason];
  return word === undefined ? null : sqw(word);
}

export interface NextEmail {
  /** Whether it is the first one. */
  readonly first: boolean;
  readonly nextAt: number | null;
  /** Theirs: the email goes out in its working hours. */
  readonly timeZone: string | null;
  /** What it waits for once it is due (CR-202), when that is known. */
  readonly waits: string | undefined;
}

/** When someone's next email goes; once it is due, what it waits for. */
export function whenNext(
  { first, nextAt, timeZone, waits }: NextEmail,
  now: number = Date.now(),
): string {
  if (waits !== undefined) return waits;
  if (nextAt === null || nextAt <= now) return plw(first ? "why.sent_next" : "why.next");
  return plw(first ? "why.first_from" : "why.next_from", {
    time: momentForBoth(nextAt, timeZone),
  });
}

function whyPaused({ reason, nextAt }: PersonPlace): string | null {
  if (reason === "campaign_draft" || reason === "campaign_paused") return plw(`why.${reason}`);
  if (reason === "out_of_office" && nextAt !== null)
    return sqw("sequences.pause.until", { date: formatDate(nextAt) });
  return sequenceWord(PAUSE_REASON, reason);
}

function whyLeftOut({ reason, detail }: PersonPlace): string | null {
  if (detail !== null && (reason === "no_reason" || reason === "not_a_fit"))
    return plw(`why.${reason}_because`, { detail });
  return worded(`why.${reason ?? ""}`);
}

/** Why this person is where they are; `waitingLine` says what a due email waits for (CR-202). */
export function whyPerson(
  person: PersonPlace,
  waitingLine: (enrollmentId: string) => string | undefined = () => undefined,
  now: number = Date.now(),
): string | null {
  const { stage, reason, nextAt, timeZone, enrollmentId } = person;
  if (person.needsALook) return plw("why.stuck");
  const waits = enrollmentId === null ? undefined : waitingLine(enrollmentId);
  switch (stage) {
    case "queued":
    case "in_sequence":
      return whenNext({ first: stage === "queued", nextAt, timeZone, waits }, now);
    case "paused":
      return whyPaused(person);
    case "replied":
    case "stopped":
      return sequenceWord(STOP_REASON, reason);
    case "finished":
      return plw("why.finished");
    case "writing":
      return worded(`why.${reason === "waiting" ? "writing" : (reason ?? "")}`);
    case "left_out":
      return whyLeftOut(person);
    case "not_started":
    case "researching":
    case "in_review":
      return worded(`why.${reason ?? ""}`);
  }
}

const COMPANY_WORDS: Readonly<Partial<Record<CompanyStage, string>>> = {
  researching: "why",
  needs_look: "thin",
  not_a_fit: "rule",
  failed: "failed",
};

/** Why this company is where it is, or null when the stage says it all. */
export function whyCompany({ stage, reason }: CompanyPlace): string | null {
  const words = COMPANY_WORDS[stage];
  return words === undefined || reason === null ? null : worded(`${words}.${reason}`);
}
