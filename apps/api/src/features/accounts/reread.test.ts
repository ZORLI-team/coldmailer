// CR-131: re-reading old account memory with today's rules, as an Owner or
// Admin asks for it. Memory is stored as it was before CR-128 and CR-130 (a
// price lock kept as a promise, a teammate kept as a pending introduction, a
// figureless promise never read), then re-read: each is fixed once, the
// answer counts them, and a second run changes nothing. Against local D1
// and R2 and the fake mail servers; fake values only.
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import {
  accountCommitmentSuggestions,
  accountCommitments,
  accountIntroductions,
  companies,
  eq,
} from "@ce/db";
import { afterEach, describe, expect, it } from "vitest";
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
import { rereadRoute } from "./http/reread-route.ts";
import { setTeamNames, type TeamNames } from "./teammates.ts";

useAccounts();

const OWNER = "usr_owner";
const PATH = "/v1/companies/account-memory/reread";
let previous: TeamNames | undefined;

function teamIs(names: readonly string[] | Error) {
  const before = setTeamNames(() =>
    names instanceof Error ? Promise.reject(names) : Promise.resolve(names),
  );
  previous ??= before;
}

afterEach(() => {
  if (previous !== undefined) setTeamNames(previous);
  previous = undefined;
});

interface Reread {
  priceLocks: number;
  introductionsDropped: number;
  suggested: number;
  messagesRead: number;
  teamRead: boolean;
  next: string | null;
}

/** Memory as it was stored before CR-128 and CR-130. */
async function oldMemory() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await connectedSmtp(workspaceId);
  const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
  const raj = { name: "Raj Patel", address: `raj@${domain}` };
  const first = await writeTo(
    mailbox,
    raj,
    "Hi Raj,\n\nThe Team plan is $49 per user per month, and your price is locked for 12 months.",
  );
  await writeTo(
    mailbox,
    raj,
    "Hi Raj,\n\nWe can start the week after you sign. Onboarding comes free of charge.",
    "Getting started",
  );
  await replyFrom(mailbox, first, raj, "Thanks. For the paperwork, talk to Sam.");
  await settle(workspaceId);
  const repository = db().forWorkspace(workspaceId);
  const [firm] = await repository.select(companies, { where: eq(companies.domain, domain) });
  // Before CR-130 a price lock was a promise with no value, keyed by its words.
  const [lock] = await repository.select(accountCommitments, {
    where: eq(accountCommitments.kind, "term"),
  });
  await repository.update(
    accountCommitments,
    {
      kind: "promise",
      value: null,
      dedupeKey: `${lock?.messageId ?? ""}:promise:your price is locked for 12 months`,
    },
    eq(accountCommitments.id, lock?.id ?? ""),
  );
  // Before CR-128 the figureless promises of the second message were not read.
  const promises = await repository.select(accountCommitments, {
    where: eq(accountCommitments.kind, "promise"),
  });
  for (const row of promises.filter((each) => each.id !== lock?.id))
    await repository.delete(accountCommitments, eq(accountCommitments.id, row.id));
  // Before CR-130 a teammate's name was kept as a pending introduction.
  expect(await repository.select(accountIntroductions)).toMatchObject([{ name: "Sam" }]);
  return { workspaceId, companyId: firm?.id ?? "", owner: { workspaceId, userId: OWNER } };
}

async function reread(as: { workspaceId: string; userId: string }, body: object = {}) {
  const response = await api("POST", PATH, as as Parameters<typeof api>[2], body);
  expect(response.status, await response.clone().text()).toBe(200);
  return await response.json<Reread>();
}

describe("re-reading old account memory", () => {
  it("CR-131 is an Owner's or Admin's: it needs settings.update", () => {
    expect(rereadRoute.permission).toBe("settings.update");
  });

  it("CR-131 fixes old memory with today's rules, counts each kind, and a second run changes nothing", async () => {
    const t = await oldMemory();
    teamIs(["Sam Rivera"]);
    const first = await reread(t.owner);
    expect(first).toMatchObject({
      priceLocks: 1,
      introductionsDropped: 1,
      suggested: 2,
      teamRead: true,
      next: null,
    });
    expect(first.messagesRead).toBeGreaterThanOrEqual(2);
    const repository = db().forWorkspace(t.workspaceId);
    const terms = await repository.select(accountCommitments, {
      where: eq(accountCommitments.kind, "term"),
    });
    expect(terms.map((row) => row.value)).toContainEqual({
      type: "term",
      term: "price_lock_months",
      amount: 12,
    });
    expect(await repository.select(accountIntroductions)).toEqual([]);
    const suggested = await repository.select(accountCommitmentSuggestions);
    expect(suggested.map((row) => [row.origin, row.status, row.kind]).sort()).toEqual([
      ["reread", "suggested", "promise"],
      ["reread", "suggested", "promise"],
    ]);
    expect(suggested.map((row) => row.text).join(" ")).toContain("start the week after you sign");

    const second = await reread(t.owner);
    expect(second).toMatchObject({ priceLocks: 0, introductionsDropped: 0, suggested: 0 });
    expect(await repository.select(accountCommitmentSuggestions)).toHaveLength(2);
  });

  it("CR-131 a dismissed suggestion from old mail does not come back on a later run", async () => {
    const t = await oldMemory();
    teamIs([]);
    await reread(t.owner);
    const repository = db().forWorkspace(t.workspaceId);
    const [one] = await repository.select(accountCommitmentSuggestions);
    const path = `/v1/companies/${t.companyId}/account/suggestions/${one?.id ?? ""}/dismiss`;
    expect((await api("POST", path, t.owner)).status).toBe(200);
    expect((await reread(t.owner)).suggested).toBe(0);
    const rows = await repository.select(accountCommitmentSuggestions);
    expect(rows.map((row) => row.status).sort()).toEqual(["dismissed", "suggested"]);
  });

  it("CR-131 when the team cannot be read, named colleagues are left as they are and the answer says so", async () => {
    const t = await oldMemory();
    teamIs(new AppError(CORE_ERRORS.unavailable, { details: { service: "buildbase" } }));
    const answer = await reread(t.owner);
    expect(answer).toMatchObject({ teamRead: false, introductionsDropped: 0, priceLocks: 1 });
    expect(await db().forWorkspace(t.workspaceId).select(accountIntroductions)).toHaveLength(1);
  });

  it("CR-131 a later call continues after `after` and does not repeat the first call's steps", async () => {
    const t = await oldMemory();
    teamIs(["Sam Rivera"]);
    const messages = await db()
      .forWorkspace(t.workspaceId)
      .select(accountCommitments, { where: eq(accountCommitments.kind, "price") });
    const last = messages[0]?.messageId ?? "";
    const later = await reread(t.owner, { after: last.replace(/.$/, "Z") });
    expect(later).toMatchObject({ priceLocks: 0, introductionsDropped: 0, next: null });
    expect(await db().forWorkspace(t.workspaceId).select(accountIntroductions)).toHaveLength(1);
    const refused = await api("POST", PATH, t.owner, { after: "not-a-message" });
    expect(refused.status).toBe(400);
  });
});
