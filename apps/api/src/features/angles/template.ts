/**
 * The first email an angle fills (AC-F040-1): a template with named slots
 * (`@ce/core/templates`). Until campaigns tie a sequence to a persona
 * (T-053), research writes each contact's angle for this built-in first
 * email: a subject, an opener that names what the evidence shows, a bridge
 * from the pain to the offer and one plain ask. `writeAngle` takes any
 * template, so a campaign can write angles for its sequence's first step.
 * Data slots come from the contact and the company, never from the writer.
 */
import type { AngleTemplate } from "@ce/db";

export const DEFAULT_FIRST_EMAIL: AngleTemplate = Object.freeze({
  subject: "{{ai:subject}}",
  body: "Hi {{first_name}},\n\n{{ai:opener}}\n\n{{ai:bridge}}\n\n{{ai:ask}}",
});

/** What the data slots read of the contact and the company. */
export interface DataFacts {
  readonly contact: { readonly name: string | null; readonly firstName: string | null };
  readonly company: { readonly name: string | null; readonly domain: string };
}

const filled = (text: string | null | undefined): string | null => {
  const trimmed = text?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

/** The contact's first name: the stored one, else the first word of their name. */
export function firstNameOf(contact: DataFacts["contact"]): string | null {
  return filled(contact.firstName) ?? filled(contact.name?.trim().split(/\s+/)[0]);
}

/** The values of the data slots a first email may use. */
export function dataValuesOf(facts: DataFacts): Record<string, string | null> {
  return {
    first_name: firstNameOf(facts.contact),
    name: filled(facts.contact.name),
    company: filled(facts.company.name) ?? facts.company.domain,
  };
}
