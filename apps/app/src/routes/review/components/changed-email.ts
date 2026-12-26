/** The first email with the changes a person made and has not approved yet, as the pane shows it. */
import type { ReviewItem } from "../queries.ts";

type Slots = ReviewItem["slots"];

/** Everything the campaign would send, its later emails included (CR-197). */
export const textOf = (
  email: NonNullable<ReviewItem["email"]>,
  followUps: ReviewItem["followUps"],
): string => [email.subject, email.body, ...followUps.map(({ body }) => body)].join("\n");

/** Whether the campaign's emails use this text: its sequence may leave one out (CR-186). */
export const isUsed = ({ email, followUps, slots }: ReviewItem, name: string): boolean => {
  const text = (slots[name] ?? "").trim();
  return email === null || text === "" || textOf(email, followUps).includes(text);
};

/** The item as it reads with `changed` in place of the texts it came with. */
export function withChanges(item: ReviewItem, changed: Slots): ReviewItem {
  // Nothing was written, so there is no email to change, only its parts (CR-225).
  if (item.email === null) return { ...item, slots: { ...item.slots, ...changed } };
  let { subject, body } = item.email;
  let { followUps } = item;
  for (const [name, text] of Object.entries(item.slots)) {
    const from = text.trim();
    const to = changed[name]?.trim() ?? from;
    if (from === "" || to === from) continue;
    // As a function, so "$" in what the person wrote stays a "$".
    subject = subject.replace(from, () => to);
    // A subject's words may also be in a sentence of the email, which stays as it is.
    if (name === "subject") continue;
    body = body.replace(from, () => to);
    followUps = followUps.map((each) => ({ ...each, body: each.body.replace(from, () => to) }));
  }
  return { ...item, slots: { ...item.slots, ...changed }, email: { subject, body }, followUps };
}
