/** The first email with the changes a person made and has not approved yet, as the pane shows it. */
import type { ReviewItem } from "../queries.ts";

type Slots = ReviewItem["slots"];

/** Whether the campaign's first email uses this text: its sequence may leave one out (CR-186). */
export const isUsed = ({ email, slots }: ReviewItem, name: string): boolean => {
  const text = (slots[name] ?? "").trim();
  return email === null || text === "" || `${email.subject}\n${email.body}`.includes(text);
};

/** The item as it reads with `changed` in place of the texts it came with. */
export function withChanges(item: ReviewItem, changed: Slots): ReviewItem {
  if (item.email === null) return item;
  let { subject, body } = item.email;
  for (const [name, text] of Object.entries(item.slots)) {
    const from = text.trim();
    const to = changed[name]?.trim() ?? from;
    if (from === "" || to === from) continue;
    // As a function, so "$" in what the person wrote stays a "$".
    subject = subject.replace(from, () => to);
    // A subject's words may also be in a sentence of the email, which stays as it is.
    if (name !== "subject") body = body.replace(from, () => to);
  }
  return { ...item, slots: { ...item.slots, ...changed }, email: { subject, body } };
}
