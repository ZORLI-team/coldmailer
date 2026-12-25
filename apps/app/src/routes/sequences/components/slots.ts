/**
 * The slots a step's template uses, read from its text as the API's
 * templates write them (`{{name}}`, `{{name?}}`, `{{ai:name}}`,
 * `{{ai:name?}}`): `data` slots come from the contact, `ai` slots from the
 * angle writer. Shown as chips under each step, and asked for when a
 * contact is enrolled by hand. The API checks the template itself.
 */
const SLOT = /\{\{(ai:)?([a-z][a-z0-9_]*)(\?)?\}\}/g;

export interface Slot {
  readonly kind: "data" | "ai";
  readonly name: string;
  readonly optional: boolean;
}

/** Each slot once, in the order the text first uses it; required wins over optional. */
export function slotsOf(...texts: readonly (string | null)[]): Slot[] {
  const found = new Map<string, Slot>();
  for (const text of texts)
    for (const match of (text ?? "").matchAll(SLOT)) {
      const kind = match[1] === undefined ? "data" : "ai";
      const name = match[2] ?? "";
      const optional = match[3] !== undefined;
      const key = `${kind}:${name}`;
      const known = found.get(key);
      if (known === undefined) found.set(key, { kind, name, optional });
      else if (known.optional && !optional) found.set(key, { ...known, optional: false });
    }
  return [...found.values()];
}

/** A slot's name as words: `first_name` reads "first name". */
export function slotLabel(slot: Pick<Slot, "name">): string {
  return slot.name.replace(/_/g, " ");
}

/** The contact's facts a template may use (the API fills these when a contact is enrolled). */
export const DATA_SLOTS: readonly string[] = ["first_name", "name", "company"];

/** The lines an agent writes from evidence for a first email (the built-in template's slots). */
export const AI_SLOTS: readonly string[] = ["subject", "opener", "bridge", "ask"];

/** The follow-ups an agent writes for each person, with the first email (CR-197); the API takes this many. */
export const FOLLOW_UP_SLOTS: readonly string[] = [
  "follow_up_1",
  "follow_up_2",
  "follow_up_3",
  "follow_up_4",
];

/** A slot as a template writes it: `{{first_name}}`, `{{ai:opener}}`. */
export function slotToken(slot: Pick<Slot, "kind" | "name">): string {
  return slot.kind === "ai" ? `{{ai:${slot.name}}}` : `{{${slot.name}}}`;
}

/** `text` with `token` added at its end, a space apart. */
export function withSlot(text: string, token: string): string {
  if (text === "" || /\s$/.test(text)) return `${text}${token}`;
  return `${text} ${token}`;
}
