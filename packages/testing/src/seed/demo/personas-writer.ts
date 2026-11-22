/**
 * The demo's persona (T-044): "Agency finance lead" for InvoiceBot, as
 * design/screens/Persona.dc.html shows it, at version 3. Its earlier
 * versions are kept, as edits keep them: version 1 wrote to finance only,
 * version 2 widened the titles, version 3 added "skip when" after the
 * founder asked to skip small teams. Every part carries its why note.
 * Its ownership row (shared, owned by the workspace's owner) is the
 * ownership writer's. Rewritten on every seed.
 */
import { FIT_THRESHOLD_DEFAULT, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import { eq, personaVersions, personas } from "@ce/db";
import type { DemoWriteContext, DemoWriter } from "./writers.ts";

/** The parts of the persona that the running example gives only as sentences. */
export const DEMO_PERSONA_PARTS = {
  seniority: {
    values: ["founder", "head", "director", "manager"],
    why: "Someone who owns billing can say yes; a junior bookkeeper cannot.",
  },
  companies: {
    industries: ["Marketing agencies", "Design studios", "IT services"],
    /** "20 to 200 staff", as the example's company filter says. */
    staff: { from: 20, to: 200 },
    locations: ["US", "UK", "India"],
  },
  signals: [
    "Hiring for accounts receivable, billing or collections",
    "Uses QuickBooks, Xero or Zoho Books",
  ],
  keywords: {
    values: ["monthly retainer", "retainer clients", "ongoing support plans"],
    why: "Agencies that bill every month say so on their own pages.",
  },
  negatives: {
    values: ["collections agency", "debt recovery"],
    why: "Those firms chase debts for others; they do not buy reminders.",
  },
  pains: {
    values: [
      "Chasing late invoices by hand every month",
      "Reminders that go out after a client has paid",
    ],
    why: "InvoiceBot sends reminders and stops them when an invoice is paid.",
  },
  disqualifiers: ["Fewer than 10 staff", "Already uses a payment-reminder tool"],
  research: {
    pages: ["Careers page", "Services or pricing page", "About page"],
    why: "Job ads show a billing hire; services pages show monthly retainers.",
  },
} as const;

const list = (values: readonly string[], why: string | null) => ({ values: [...values], why });

export const personasWriter: DemoWriter = {
  name: "personas",
  write(context: DemoWriteContext) {
    const { db, workspaceId, target, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const { persona } = data;
    const parts = DEMO_PERSONA_PARTS;
    const owner = target.ownerId;
    const content = (version: number) => ({
      personaId: persona.id,
      version,
      name: persona.name,
      offerId: persona.offerId,
      titles: list(version === 1 ? persona.titles.slice(0, 2) : persona.titles, persona.titlesWhy),
      seniority: list(parts.seniority.values, parts.seniority.why),
      companies: {
        industries: [...parts.companies.industries],
        employeesMin: parts.companies.staff.from,
        employeesMax: parts.companies.staff.to,
        locations: [...parts.companies.locations],
        why: persona.companies.why,
      },
      signals: list(parts.signals, persona.buyingSignals.why),
      keywords: list(parts.keywords.values, parts.keywords.why),
      negatives: list(parts.negatives.values, parts.negatives.why),
      pains: list(parts.pains.values, parts.pains.why),
      disqualifiers:
        version < persona.version
          ? list([], null)
          : list(parts.disqualifiers, persona.skipWhen.why),
      research: {
        pages: [...parts.research.pages],
        maxPages: RESEARCH_MAX_PAGES,
        fitThreshold: FIT_THRESHOLD_DEFAULT,
        why: parts.research.why,
      },
      savedBy: owner,
    });
    const versions = Array.from({ length: persona.version }, (_, at) => content(at + 1));
    const queries = [
      workspace.delete(personaVersions, eq(personaVersions.personaId, persona.id)),
      workspace.delete(personas, eq(personas.id, persona.id)),
      workspace.insert(personas, {
        id: persona.id,
        name: persona.name,
        version: persona.version,
        offerId: persona.offerId,
        createdBy: owner,
        updatedBy: owner,
      }),
      workspace.insert(personaVersions, versions),
    ];
    for (const query of queries) context.uow.add(query);
    // The persona and each of its versions.
    return 1 + versions.length;
  },
};
