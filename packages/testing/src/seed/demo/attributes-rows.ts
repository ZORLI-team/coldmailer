/**
 * The demo's attributes (CR-127), written by the accounts writer beside
 * Copperleaf Digital's account memory: the currency prices are quoted in
 * (on the company), Priya's preferred meeting length (on the contact) and
 * the owner's calendar link (on the member who sends). Defined and set by
 * the workspace's owner; rewritten, never doubled, on every seed.
 */
import type { IdFactory } from "@ce/core/ids";
import {
  attributeDefinitions,
  attributeValues,
  inArray,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";

const DEFINITIONS = [
  {
    key: "price_quote_currency",
    title: "Quote currency",
    description: "Quote prices in this currency. Only mention it if they ask about price.",
    appliesTo: "company",
    valueType: "choice",
    choices: ["USD", "GBP", "EUR"],
  },
  {
    key: "preferred_meeting_length_minutes",
    title: "Meeting length",
    description: "Propose meetings of this many minutes.",
    appliesTo: "contact",
    valueType: "number",
    choices: null,
  },
  {
    key: "calendar_link",
    title: "Calendar link",
    description: "Offer this link when they want to meet, instead of asking for a time.",
    appliesTo: "member",
    valueType: "text",
    choices: null,
  },
] as const;

export interface DemoAttributeTargets {
  readonly companyId: string;
  readonly contactId: string;
  readonly ownerId: string;
  readonly setAt: number;
}

/** The statements, and how many rows they insert (three attributes and their three values). */
export function attributeRows(
  workspace: ScopedRepository,
  ids: IdFactory,
  targets: DemoAttributeTargets,
): { queries: ScopedQuery<unknown>[]; rows: number; currencyId: string } {
  const keys = DEFINITIONS.map((each) => each.key);
  const [currency, length, calendar] = [ids("atr"), ids("atr"), ids("atr")];
  const set = { setBy: targets.ownerId, setAt: targets.setAt };
  const queries = [
    workspace.delete(
      attributeValues,
      inArray(
        attributeValues.attributeId,
        workspace.values(
          attributeDefinitions,
          attributeDefinitions.id,
          inArray(attributeDefinitions.key, keys),
        ),
      ),
    ),
    workspace.delete(attributeDefinitions, inArray(attributeDefinitions.key, keys)),
    workspace.insert(
      attributeDefinitions,
      DEFINITIONS.map((definition) => ({
        id: { company: currency, contact: length, member: calendar }[definition.appliesTo],
        ...definition,
        choices: definition.choices === null ? null : [...definition.choices],
        archivedAt: null,
        changedBy: targets.ownerId,
      })),
    ),
    workspace.insert(attributeValues, [
      {
        attributeId: currency,
        appliesTo: "company",
        entityId: targets.companyId,
        value: "USD",
        ...set,
      },
      {
        attributeId: length,
        appliesTo: "contact",
        entityId: targets.contactId,
        value: 30,
        ...set,
      },
      {
        attributeId: calendar,
        appliesTo: "member",
        entityId: targets.ownerId,
        value: "https://cal.example/founder",
        ...set,
      },
    ]),
  ];
  return { queries, rows: DEFINITIONS.length * 2, currencyId: currency };
}
