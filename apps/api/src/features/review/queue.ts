/**
 * The review queue as the screen lists it (F-041): one row per waiting
 * angle, the company's best fit first, with who the angle is for and
 * whether their address may be enrolled; only angles written for a persona
 * the member may see (AC-F034-4).
 */
import type { Database } from "@ce/db";
import type { AngleRow } from "../angles/index.ts";
import { personasById } from "../personas/store.ts";
import { visiblePersonaIdsIn, type PersonaViewer } from "../personas/visible.ts";
import {
  companiesById,
  contactsById,
  emailsOfContacts,
  type FitRow,
  queueCompanies,
  waitingAngles,
  type ContactEmailRow,
} from "./store.ts";
import type { ListRead, Page } from "../../http/lists/index.ts";

/** The personas among `ids` the member may see. */
export const visiblePersonaIds = visiblePersonaIdsIn;

/** The contact's address as the queue shows it: its last check, or none. */
export function addressOf(email: ContactEmailRow | undefined) {
  return email === undefined
    ? null
    : {
        address: email.address,
        status: email.status,
        reason: email.reason,
        source: email.source,
        foundWith: email.source === "agent" ? email.sourceDetail : null,
        checkedAt: email.checkedAt,
      };
}

export interface QueueItem {
  readonly contactId: string;
  readonly companyId: string;
  readonly runId: string;
  readonly personaId: string;
  readonly personaName: string | null;
  readonly companyName: string;
  readonly contactName: string | null;
  readonly title: string | null;
  readonly email: ReturnType<typeof addressOf>;
  readonly score: number | null;
  readonly status: AngleRow["status"];
}

export async function reviewQueue(
  db: Database,
  member: PersonaViewer,
  read: ListRead<number>,
): Promise<{ items: QueueItem[] } & Omit<Page<FitRow, number>, "rows">> {
  const workspace = db.forWorkspace(member.workspaceId);
  const { rows: fits, ...next } = await queueCompanies(workspace, read);
  const waiting = await waitingAngles(workspace, fits);
  const visible = await visiblePersonaIds(
    db,
    member,
    waiting.map((angle) => angle.personaId),
  );
  const shown = waiting.filter((angle) => visible.has(angle.personaId));
  const contactIds = shown.map((angle) => angle.contactId);
  const [companies, contacts, emails, personas] = await Promise.all([
    companiesById(
      workspace,
      read.wants("companyName") ? shown.map((angle) => angle.companyId) : [],
    ),
    contactsById(workspace, read.wants("contactName", "title") ? contactIds : []),
    emailsOfContacts(workspace, read.wants("email") ? contactIds : []),
    personasById(workspace, read.wants("personaName") ? [...visible] : []),
  ]);
  const company = new Map(companies.map((row) => [row.id, row]));
  const contact = new Map(contacts.map((row) => [row.id, row]));
  const email = new Map(emails.map((row) => [row.contactId, row]));
  const persona = new Map(personas.map((row) => [row.id, row.name]));
  const byCompany = new Map<string, AngleRow[]>();
  for (const angle of shown)
    byCompany.set(angle.companyId, [...(byCompany.get(angle.companyId) ?? []), angle]);
  const items = fits.flatMap((fit) =>
    (byCompany.get(fit.companyId) ?? []).map((angle) => {
      const found = company.get(angle.companyId);
      const person = contact.get(angle.contactId);
      return {
        contactId: angle.contactId,
        companyId: angle.companyId,
        runId: angle.runId,
        personaId: angle.personaId,
        personaName: persona.get(angle.personaId) ?? null,
        companyName: found?.name ?? found?.domain ?? angle.companyId,
        contactName: person?.name ?? null,
        title: person?.title ?? null,
        email: addressOf(email.get(angle.contactId)),
        score: fit.score,
        status: angle.status,
      };
    }),
  );
  return { items: read.trim(items), ...next };
}
