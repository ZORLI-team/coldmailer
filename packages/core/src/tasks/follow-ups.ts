/**
 * The follow-ups written for each person (CR-197). A sequence's later email
 * says where the text goes with `{{ai:follow_up_1}}`, `{{ai:follow_up_2}}`
 * and so on; whoever writes the first email then writes these with it, and
 * a person approves them together.
 */
import { FOLLOW_UP_MAX_WORDS, FOLLOW_UPS_WRITTEN_MAX } from "../constants/index.ts";
import { FIRST_EMAIL_SLOTS } from "./first-email.ts";
import type { TaskField } from "./form.ts";

/** The slots, in the order the emails go out. */
export const FOLLOW_UP_SLOTS: readonly string[] = Object.freeze(
  Array.from({ length: FOLLOW_UPS_WRITTEN_MAX }, (_, at) => `follow_up_${String(at + 1)}`),
);

/** Every slot written for one person, the first email's first. */
export const WRITTEN_SLOTS: readonly string[] = Object.freeze([
  ...FIRST_EMAIL_SLOTS,
  ...FOLLOW_UP_SLOTS,
]);

export const isFollowUpSlot = (name: string): boolean => FOLLOW_UP_SLOTS.includes(name);

const fieldOf = (name: string): TaskField => ({
  name,
  label: `Follow-up ${String(FOLLOW_UP_SLOTS.indexOf(name) + 1)}`,
  kind: "text",
  required: true,
  source: false,
  help: `The text of a later email, sent only if nobody answers: something the emails before it do not say, in at most ${String(FOLLOW_UP_MAX_WORDS)} words.`,
});

/** The form with a field for each of these follow-ups. */
export const formWithFollowUps = (
  form: readonly TaskField[],
  slots: readonly string[],
): TaskField[] => [
  ...form.filter(({ name }) => !isFollowUpSlot(name)),
  ...FOLLOW_UP_SLOTS.filter((name) => slots.includes(name)).map(fieldOf),
];

/** The follow-ups a form asks for. */
export const followUpsIn = (form: readonly TaskField[] | null): string[] =>
  FOLLOW_UP_SLOTS.filter((name) => (form ?? []).some((field) => field.name === name));
