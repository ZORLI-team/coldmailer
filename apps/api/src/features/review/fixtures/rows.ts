/**
 * The rows research, fit scoring, contact finding and the angle writer
 * leave for a company, written as those features write them: the company
 * as an import adds it, a finished run with two quotes and its fit, and a
 * person with a checked address and the angle the run wrote for them. Fake
 * values only.
 */
import { newId, type Id } from "@ce/core/ids";
import {
  angles,
  companies,
  contactEmails,
  contacts,
  eq,
  evidence,
  fitScores,
  researchBriefs,
  type AngleClaim,
} from "@ce/db";
import { DEFAULT_FIRST_EMAIL } from "../../angles/index.ts";
import { clock, db } from "../../mailboxes/fixtures/mailboxes-api.ts";

export interface CompanyFacts {
  readonly name?: string;
  readonly employees?: number | null;
  readonly industry?: string | null;
  readonly location?: string | null;
}

/** A company as an import adds it. */
export async function companyIn(
  workspaceId: Id<"ws">,
  facts: CompanyFacts = {},
): Promise<Id<"co">> {
  const id = newId("co");
  const data = db();
  await data.batch([
    data.forWorkspace(workspaceId).insert(companies, {
      id,
      name: facts.name ?? "Northwind Studio",
      domain: `northwind-${id.slice(-6).toLowerCase()}.example`,
      employees: facts.employees ?? null,
      industry: facts.industry ?? null,
      location: facts.location ?? null,
      status: "new",
      source: "csv",
      importId: null,
      addedBy: "test",
    }),
  ]);
  return id;
}

export interface Scored {
  readonly status?: "accepted" | "rejected";
  readonly source?: "rules" | "model" | "person";
  readonly score?: number | null;
  readonly rule?: string | null;
  readonly threshold?: number;
}

/** A finished research run of the company for the persona, with two quotes and its fit. */
export async function researchedIn(
  workspaceId: Id<"ws">,
  companyId: Id<"co">,
  personaId: string,
  scored: Scored = {},
): Promise<Id<"cor">> {
  const runId = newId("cor");
  const data = db();
  const workspace = data.forWorkspace(workspaceId);
  const now = clock.now();
  await data.batch([
    workspace.delete(researchBriefs, eq(researchBriefs.companyId, companyId)),
    workspace.delete(fitScores, eq(fitScores.companyId, companyId)),
    workspace.insert(researchBriefs, {
      companyId,
      run: 1,
      runId,
      savedRun: 1,
      personaId,
      personaVersion: 1,
      status: "completed",
      thinReason: null,
      failureReason: null,
      needsReview: false,
      brief: "Retainer agency of about 60 people, hiring billing help.",
      facts: null,
      pages: [],
      model: null,
      provider: null,
      promptVersion: null,
      startedBy: null,
      startedAt: now,
      finishedAt: now,
    }),
    workspace.insert(evidence, [
      quote(companyId, 1, "services", "Services", "monthly retainers for 120+ brands"),
      quote(companyId, 2, "careers", "Careers", "Now hiring: Billing Coordinator"),
    ]),
    workspace.insert(fitScores, {
      companyId,
      personaId,
      personaVersion: 1,
      runId,
      status: scored.status ?? "accepted",
      source: scored.source ?? "model",
      score: scored.score === undefined ? 82 : scored.score,
      threshold: scored.threshold ?? 60,
      rule: scored.rule ?? null,
      reason: "Agency on monthly retainers, hiring billing.",
      model: null,
      provider: null,
      promptVersion: null,
      inputsHash: null,
      scoredAt: now,
      movedBackBy: null,
      movedBackAt: null,
    }),
  ]);
  return runId;
}

function quote(companyId: string, rank: number, path: string, title: string, snippet: string) {
  return {
    companyId,
    run: 1,
    rank,
    sourceUrl: `https://northwind.example/${path}`,
    pageTitle: title,
    snippet,
    supports: "signals",
    capturedAt: clock.now(),
    pageHash: "0".repeat(64),
  };
}

export const SLOTS = {
  subject: "Reminders for 120+ retainers",
  opener: "Northwind runs monthly retainers for 120+ brands and is hiring a billing coordinator.",
  bridge: "InvoiceBot sends the payment reminders and stops each one when a client pays.",
  ask: "Worth a 15-minute look next week?",
};

export interface ContactFacts {
  readonly title?: string;
  readonly email?: string | null;
  readonly emailStatus?: "valid" | "risky" | "invalid";
  /** The tool an agent says gave it the address (CR-250); else it was seen on a page. */
  readonly foundWith?: string;
  readonly timeZone?: string | null;
  readonly status?: "ready" | "flagged";
  /** Slots the AI wrote that the template lacks (check `slot_unknown`). */
  readonly extraSlots?: Readonly<Record<string, string>>;
  /** What the email was written with. */
  readonly writtenWith?: string;
}

/** A person at the company with a checked address, and the angle the run wrote for them. */
export async function contactWithAngle(
  workspaceId: Id<"ws">,
  companyId: Id<"co">,
  runId: string,
  personaId: string,
  facts: ContactFacts = {},
): Promise<Id<"ct">> {
  const id = newId("ct");
  const email =
    facts.email === undefined
      ? `daniel-${id.slice(-6).toLowerCase()}@northwind.example`
      : facts.email;
  const data = db();
  const workspace = data.forWorkspace(workspaceId);
  const claims: AngleClaim[] = [
    {
      text: "monthly retainers for 120+ brands",
      about: "prospect",
      sources: [
        {
          label: "E1",
          id: `${companyId}/research/1/evidence/1`,
          quote: "monthly retainers for 120+ brands",
        },
      ],
    },
  ];
  const flagged = facts.status === "flagged";
  await data.batch([
    workspace.insert(contacts, {
      id,
      companyId,
      email,
      name: "Daniel Okafor",
      firstName: "Daniel",
      title: facts.title ?? "Operations Director",
      timeZone: facts.timeZone === undefined ? "America/New_York" : facts.timeZone,
      status: "new",
      importId: null,
      addedBy: "test",
    }),
    ...(email === null
      ? []
      : [
          workspace.insert(contactEmails, {
            address: email,
            contactId: id,
            companyId,
            domain: "northwind.example",
            source: facts.foundWith === undefined ? "page" : "agent",
            sourceDetail: facts.foundWith ?? "https://northwind.example/team",
            pattern: null,
            status: facts.emailStatus ?? "valid",
            reason: facts.foundWith === undefined ? "seen_on_page" : "given_by_agent",
            checks: { syntax: true, mx: "found", pattern: "none", freeMail: false, verifier: null },
            foundAt: clock.now(),
            checkedAt: clock.now(),
            runId,
          }),
        ]),
    workspace.insert(angles, {
      contactId: id,
      companyId,
      runId,
      personaId,
      personaVersion: 1,
      offerId: null,
      offerVersion: null,
      status: flagged ? "flagged" : "ready",
      reason: flagged ? "check_failed" : null,
      useCase: "Automate reminders for a large book of monthly retainer invoices.",
      pain: "A billing hire suggests reminders are sent by hand today.",
      whyNow: "something_changed",
      template: DEFAULT_FIRST_EMAIL,
      slots: { ...SLOTS, ...facts.extraSlots },
      subject: SLOTS.subject,
      body: `Hi Daniel,\n\n${SLOTS.opener}\n\n${SLOTS.bridge}\n\n${SLOTS.ask}`,
      claims,
      failedChecks: flagged
        ? [{ check: "quote_not_found", detail: "A quote is not on the page." }]
        : [],
      attempts: flagged ? 2 : 1,
      model: null,
      provider: null,
      promptVersion: facts.writtenWith ?? null,
      writtenAt: clock.now(),
    }),
  ]);
  return id;
}
