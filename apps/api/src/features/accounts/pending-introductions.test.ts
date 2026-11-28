// CR-130: an introduction by name only that no contact matches yet is shown
// on the account ("Introduced by Raj Patel: 'Kim' (no contact yet)") to
// those who may read the mailbox it was read in, and can be removed with
// the permission that removes a relationship. Against local D1 and R2 and
// the fake mail servers; fake values only.
import { accountIntroductions, and, companies, eq, resourceScopes } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  api,
  connectedSmtp,
  db,
  provisionedWorkspace,
  replyFrom,
  settle,
  useAccounts,
  writeTo,
} from "./fixtures/accounts.ts";
// After the fixtures, which load the whole API the routes belong to.
import { removeIntroductionRoute, removeRelationshipRoute } from "./http/account-routes.ts";

useAccounts();

const OWNER = "usr_owner";

interface Account {
  people: { people: { id: string; email: string | null }[] }[];
  introductions: { name: string; introducedBy: string; threadId: string | null }[];
}

async function namedAccount(text: string) {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const raj = { name: "Raj Patel", address: `raj@${domain}` };
  const sent = await writeTo(mailbox, raj, "Hi Raj,\n\nWorth a short call?");
  await replyFrom(mailbox, sent, raj, text);
  await settle(workspaceId);
  const [firm] = await db()
    .forWorkspace(workspaceId)
    .select(companies, { where: eq(companies.domain, domain) });
  const path = `/v1/companies/${firm?.id ?? ""}/account`;
  return { workspaceId, mailbox, path, owner: { workspaceId, userId: OWNER } };
}

async function json<T>(response: Response, status: number): Promise<T> {
  expect(response.status, await response.clone().text()).toBe(status);
  return await response.json<T>();
}

describe("pending introductions on the account", () => {
  it("CR-130 a name no contact has yet shows on the account with who named them", async () => {
    const { path, owner } = await namedAccount("For the contract, talk to James, our lawyer.");
    const account = await json<Account>(await api("GET", path, owner), 200);
    const raj = account.people[0]?.people[0];
    expect(account.introductions).toMatchObject([{ name: "James", introducedBy: raj?.id }]);
    expect(account.introductions[0]?.threadId).toMatch(/^thr_/);
  });

  it("CR-130 a pending introduction from a private mailbox shows only to those who may read it", async () => {
    const { workspaceId, mailbox, path, owner } = await namedAccount("Please loop in James.");
    await db()
      .forWorkspace(workspaceId)
      .update(
        resourceScopes,
        { scope: "personal" },
        and(
          eq(resourceScopes.resourceType, "mailbox"),
          eq(resourceScopes.resourceId, mailbox.mailboxId),
        ),
      );
    const colleague = { workspaceId, userId: "usr_colleague" };
    expect((await json<Account>(await api("GET", path, colleague), 200)).introductions).toEqual([]);
    const mine = await json<Account>(await api("GET", path, owner), 200);
    const raj = mine.introductions[0]?.introducedBy ?? "";
    const removal = await api("DELETE", `${path}/introductions/${raj}/James`, colleague);
    expect(removal.status).toBe(404);
    expect(await db().forWorkspace(workspaceId).select(accountIntroductions)).toHaveLength(1);
  });

  it("CR-130 removing a pending introduction forgets the name, with the permission that removes a relationship", async () => {
    const { workspaceId, path, owner } = await namedAccount("You should speak with James Okafor.");
    expect(removeIntroductionRoute.permission).toBe(removeRelationshipRoute.permission);
    const before = await json<Account>(await api("GET", path, owner), 200);
    const raj = before.introductions[0]?.introducedBy ?? "";
    // Case and spaces do not matter, as when names are matched.
    const removed = await json<{ name: string }>(
      await api(
        "DELETE",
        `${path}/introductions/${raj}/${encodeURIComponent("james  OKAFOR")}`,
        owner,
      ),
      200,
    );
    expect(removed.name).toBe("James Okafor");
    expect((await json<Account>(await api("GET", path, owner), 200)).introductions).toEqual([]);
    expect(await db().forWorkspace(workspaceId).select(accountIntroductions)).toEqual([]);
    const again = await api("DELETE", `${path}/introductions/${raj}/James%20Okafor`, owner);
    expect(again.status).toBe(404);
  });
});
