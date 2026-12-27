/**
 * Which known addresses say how a company writes its addresses (CR-249):
 * only those somebody saw, on a page, in a reply or in a person's import.
 * One made from the pattern says nothing about it, or each guess would
 * confirm the next; nor does one an agent gave (CR-243).
 */
import type { Database } from "@ce/db";
import { suppressedAmong } from "../../suppression/index.ts";
import type { ContactEmailRow, ContactRow } from "../store.ts";
import type { KnownPerson } from "./choose.ts";

const SEEN: ReadonlySet<ContactEmailRow["source"]> = new Set(["page", "import", "referral"]);

/** `known` with only the addresses somebody saw; `agents` are the imports an agent gave. */
export function seenAddresses(
  known: readonly ContactRow[],
  rows: ReadonlyMap<string, ContactEmailRow>,
  agents: ReadonlySet<string | null>,
): KnownPerson[] {
  return known.map((person) => {
    const row = person.email === null ? undefined : rows.get(person.email);
    const seen = row === undefined ? !agents.has(person.importId) : SEEN.has(row.source);
    return { name: person.name, email: seen ? person.email : null };
  });
}

/** Whether an address made from the company's pattern bounced. */
export async function guessBounced(
  db: Database,
  rows: Iterable<ContactEmailRow>,
): Promise<boolean> {
  const guesses = [...rows].filter((row) => row.source === "pattern").map((row) => row.address);
  return guesses.length > 0 && (await suppressedAmong(db, guesses, "bounced")).size > 0;
}
