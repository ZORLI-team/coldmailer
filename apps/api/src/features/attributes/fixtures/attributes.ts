/**
 * Attributes' Workers test harness (CR-127), on account memory's: a company
 * made from mail to Raj at its domain (Raj its contact), called as the
 * workspace's owner, or as a member who lacks `settings.update` (Owners and
 * Admins hold it); the member directory answers OWNER and MEMBER as the
 * workspace's members (CR-128; the BuildBase one is tested over MCP). Every
 * address is on a reserved `.example` domain; fake values only.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { companies, contacts, eq, mailboxes } from "@ce/db";
import { afterAll, beforeAll, expect } from "vitest";
import { setPermissionGuard, type PermissionGuard } from "../../../http/registry.ts";
import {
  setMemberDirectory,
  type MemberDirectory,
} from "../../../platform/ownership/http/members.ts";
import {
  connectedSmtp,
  db,
  provisionedWorkspace,
  settle,
  useAccounts,
  writeTo,
} from "../../accounts/fixtures/accounts.ts";

export { api, db } from "../../accounts/fixtures/accounts.ts";

export const OWNER = "usr_owner";
/** A member without `settings.update`. */
export const MEMBER = "usr_member";

/** The account harness, with `settings.update` refused to MEMBER. */
export function useAttributes(): void {
  useAccounts();
  let previous: PermissionGuard | undefined;
  let members: MemberDirectory | undefined;
  beforeAll(() => {
    previous = setPermissionGuard((c, permission) =>
      (c.req.header("X-Test-User") === MEMBER && permission === "settings.update") ||
      permission === "ownership.manage"
        ? Promise.reject(new AppError(CORE_ERRORS.forbidden, { details: { permission } }))
        : Promise.resolve(),
    );
    members = setMemberDirectory(() => {
      directoryReads.count += 1;
      return Promise.resolve([OWNER, MEMBER]);
    });
  });
  afterAll(() => {
    if (previous !== undefined) setPermissionGuard(previous);
    if (members !== undefined) setMemberDirectory(members);
  });
}

/** How many times the member directory was read (CR-128): the workspace's members are OWNER and MEMBER. */
export const directoryReads = { count: 0 };

export interface Attribute {
  id: string;
  key: string;
  appliesTo: string;
  valueType: string;
  choices: string[] | null;
  archivedAt: number | null;
}

export interface Value {
  attributeId: string;
  key: string;
  value: unknown;
  setBy: string | null;
}

export async function json<T>(response: Response, status: number): Promise<T> {
  expect(response.status, await response.clone().text()).toBe(status);
  return await response.json<T>();
}

/** A company made from mail to Raj at its domain, with Raj as its contact. */
export async function workspaceWithCompany() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  await writeTo(mailbox, { name: "Raj Patel", address: `raj@${domain}` }, "Hi Raj,\n\nA call?");
  await settle(workspaceId);
  const repository = db().forWorkspace(workspaceId);
  const [firm] = await repository.select(companies, { where: eq(companies.domain, domain) });
  const [raj] = await repository.select(contacts, {
    where: eq(contacts.companyId, firm?.id ?? ""),
  });
  const [box] = await repository.select(mailboxes, {
    where: eq(mailboxes.id, mailbox.mailboxId),
  });
  return {
    workspaceId,
    mailbox,
    companyId: firm?.id ?? "",
    contactId: raj?.id ?? "",
    sender: box?.connectedBy ?? "",
    owner: { workspaceId, userId: OWNER },
    member: { workspaceId, userId: MEMBER },
  };
}

export const CURRENCY = {
  key: "price_quote_currency",
  title: "Quote currency",
  description: "Quote prices in this currency. Only mention it if they ask about price.",
  appliesTo: "company",
  valueType: "choice",
  choices: ["EUR", "USD", "GBP"],
};
