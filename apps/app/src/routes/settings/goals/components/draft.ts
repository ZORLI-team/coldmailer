/**
 * A goal while it is being written (CR-255): days as they are typed, and an
 * id for each win and fact that stays while others are removed. `readDraft`
 * gives the content the API takes, or null while something is missing.
 */
import {
  ATTRIBUTE_KEY_MAX_CHARACTERS,
  WIN_CHECK_DAYS_MAX,
  WIN_CHECK_EVERY_DAYS,
} from "@ce/core/constants";
import type { GoalInput } from "../../../../components/goals/queries.ts";

type GoalWin = GoalInput["wins"][number];
type GoalKeep = GoalInput["keeps"][number];

export interface WinDraft {
  readonly id: string;
  /** What wins are recorded under; empty until saved, then it never changes. */
  readonly key: string;
  readonly name: string;
  readonly checked: boolean;
  readonly check: string;
  readonly days: string;
}

export interface KeepDraft extends GoalKeep {
  readonly id: string;
}

export interface GoalDraft extends Omit<GoalInput, "wins" | "keeps"> {
  readonly wins: readonly WinDraft[];
  readonly keeps: readonly KeepDraft[];
}

let made = 0;
function newId(): string {
  made += 1;
  return `new-${String(made)}`;
}

export const newWin = (): WinDraft => ({
  id: newId(),
  key: "",
  name: "",
  checked: false,
  check: "",
  days: String(WIN_CHECK_EVERY_DAYS),
});

export const newKeep = (): KeepDraft => ({
  id: newId(),
  key: "",
  title: "",
  description: "",
  appliesTo: "contact",
  valueType: "text",
});

export function draftOf(goal: GoalInput | null): GoalDraft {
  if (goal === null)
    return { name: "", sells: false, want: "", lookFor: "", wins: [newWin()], keeps: [] };
  const { name, sells, want, lookFor } = goal;
  return {
    ...{ name, sells, want, lookFor },
    wins: goal.wins.map((win) => ({
      ...newWin(),
      key: win.key,
      name: win.name,
      checked: win.check !== null,
      check: win.check ?? "",
      ...(win.checkEveryDays === null ? {} : { days: String(win.checkEveryDays) }),
    })),
    keeps: goal.keeps.map((keep) => ({ ...newKeep(), ...keep })),
  };
}

export function daysOf(text: string): number | null {
  const days = Number(text.trim());
  return text.trim() !== "" && Number.isInteger(days) && days >= 1 && days <= WIN_CHECK_DAYS_MAX
    ? days
    : null;
}

/** `Podcast guest` as `podcast_guest`, with a number after it when that key is used. */
export function keyFor(name: string, used: ReadonlySet<string>, fallback: string): string {
  const words = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[^a-z]+/, "")
    // Room for the number.
    .slice(0, ATTRIBUTE_KEY_MAX_CHARACTERS / 2)
    .replace(/_+$/, "");
  const base = words === "" ? fallback : words;
  let key = base;
  for (let count = 2; used.has(key); count += 1) key = `${base}_${String(count)}`;
  return key;
}

const blank = (text: string) => text.trim() === "";
const winReady = ({ name, checked, check, days }: WinDraft) =>
  !blank(name) && (!checked || (!blank(check) && daysOf(days) !== null));

function winOf(draft: WinDraft, used: Set<string>): GoalWin {
  const key = draft.key === "" ? keyFor(draft.name, used, "win") : draft.key;
  used.add(key);
  return {
    ...{ key, name: draft.name.trim() },
    check: draft.checked ? draft.check.trim() : null,
    checkEveryDays: draft.checked ? daysOf(draft.days) : null,
  };
}

function keepOf(draft: KeepDraft, used: Set<string>): GoalKeep {
  const key = draft.key === "" ? keyFor(draft.title, used, "fact") : draft.key;
  used.add(key);
  const { appliesTo, valueType } = draft;
  return {
    ...{ key, appliesTo, valueType },
    title: draft.title.trim(),
    description: draft.description.trim(),
  };
}

export function readDraft(draft: GoalDraft): GoalInput | null {
  const { name, sells, want, lookFor, wins, keeps } = draft;
  if ([name, want, lookFor].some(blank) || !wins.every(winReady)) return null;
  if (keeps.some((keep) => blank(keep.title) || blank(keep.description))) return null;
  const winKeys = new Set(wins.map(({ key }) => key));
  const keepKeys = new Set(keeps.map(({ key }) => key));
  return {
    ...{ name: name.trim(), sells, want: want.trim(), lookFor: lookFor.trim() },
    wins: wins.map((win) => winOf(win, winKeys)),
    keeps: keeps.map((keep) => keepOf(keep, keepKeys)),
  };
}
