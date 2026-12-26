// CR-211: every list answers the same value for a field asked for alone as it
// does among all of them, whichever columns and lookups it then leaves out.
import { newId } from "@ce/core/ids";
import {
  deadLetters,
  dncDomains,
  drafts,
  enrollments,
  eq,
  fitScores,
  inboxThreads,
  offers,
  resourceScopes,
  webhookDeliveries,
} from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  launchedCampaign,
  send,
  useRecordedWorkflows,
  useReview,
} from "../../features/campaigns/fixtures/campaigns.ts";
import { seededCompany, seededPeople } from "../../features/data-rights/fixtures/people.ts";

useReview();
useRecordedWorkflows();

type Item = Record<string, unknown>;

/** A workspace with a row or more in every list. */
async function filled() {
  const setUp = await launchedCampaign();
  const { as, workspaceId, sequenceId, mailboxId, companyId, persona } = setUp;
  const workspace = db().forWorkspace(workspaceId);
  await seededPeople(workspaceId, await seededCompany(workspaceId), ["Dana Okafor"]);
  const endpoint = await send("POST", "/v1/webhook-endpoints", as, {
    url: "https://hooks.brightside.example/zorli",
    events: ["campaign.launched"],
  });
  expect(endpoint.status).toBe(201);
  const { id: endpointId } = (await endpoint.json<{ endpoint: { id: string } }>()).endpoint;
  const task = { type: "look_something_up", title: "Team size", companyId };
  expect((await send("POST", "/v1/tasks", as, task)).status).toBe(201);
  const [draft] = await workspace.select(drafts);
  // The seeded rows are of a mailbox and an endpoint of their own: give them these.
  await workspace.update(drafts, { mailboxId });
  await workspace.update(inboxThreads, { mailboxId });
  await workspace.update(enrollments, { mailboxId, sequenceId });
  await workspace.update(webhookDeliveries, { endpointId });
  await workspace.update(
    resourceScopes,
    { scope: "shared" },
    eq(resourceScopes.resourceId, mailboxId),
  );
  await workspace.insert(offers, {
    id: newId("ofr"),
    name: "Reminders",
    answersAdded: 0,
    version: 1,
    createdBy: "usr_owner",
    updatedBy: "usr_owner",
  });
  await workspace.insert(dncDomains, {
    domain: "rival.example",
    source: "manual",
    addedBy: "usr_owner",
  });
  await workspace.insert(deadLetters, {
    eventId: newId("evt"),
    handler: "inbox.thread_updater",
    eventType: "message.received",
    errorCode: "core.internal",
    errorMessage: "It failed.",
    attempts: 3,
    firstFailedAt: clock.now(),
    lastFailedAt: clock.now(),
    message: { correlationId: newId("cor") },
    replayedAt: null,
  });
  const [fit] = await workspace.select(fitScores);
  if (fit === undefined || draft === undefined) throw new Error("nothing seeded");
  await workspace.insert(fitScores, {
    ...fit,
    personaId: persona.id,
    companyId: newId("co"),
    status: "rejected",
    reason: "Too small.",
  });
  const paths = [
    "/v1/campaigns",
    "/v1/campaigns/do-not-contact",
    "/v1/companies",
    "/v1/dead-letters",
    "/v1/domains",
    "/v1/drafts/waiting",
    `/v1/drafts/${draft.id}/versions`,
    "/v1/events",
    "/v1/fit/rejected",
    "/v1/mailboxes",
    "/v1/mailboxes/health",
    "/v1/offers",
    "/v1/personas",
    "/v1/places",
    "/v1/resources?type=mailbox",
    "/v1/review",
    "/v1/sequences",
    `/v1/sequences/${sequenceId}/enrollments`,
    "/v1/task-types",
    "/v1/tasks?group=waiting",
    "/v1/threads",
    "/v1/webhook-endpoints",
    `/v1/webhook-endpoints/${endpointId}/deliveries`,
  ];
  return { as, paths };
}

describe("choosing the fields of any list (CR-211)", () => {
  it("CR-211 a field asked for alone is the one among all", async () => {
    const { as, paths } = await filled();
    const read = async (path: string) => {
      const response = await send("GET", path, as);
      expect(response.status, path).toBe(200);
      return (await response.json<{ items: Item[] }>()).items;
    };
    const empty: string[] = [];
    for (const path of paths) {
      const all = await read(path);
      if (all.length === 0) empty.push(path);
      const names = [...new Set(all.flatMap((item) => Object.keys(item)))];
      const join = path.includes("?") ? "&" : "?";
      await Promise.all(
        names.map(async (name) => {
          const chosen = await read(`${path}${join}fields=${name}`);
          expect(chosen, `${path} ${name}`).toEqual(
            all.map((item, at) =>
              Object.fromEntries(Object.keys(chosen[at] ?? {}).map((key) => [key, item[key]])),
            ),
          );
          for (const [at, item] of all.entries())
            if (name in item) expect(chosen[at], `${path} ${name}`).toHaveProperty(name);
          if (names.length > 4)
            expect(Object.keys(chosen[0] ?? {}).length, `${path} ${name}`).toBeLessThan(4);
        }),
      );
    }
    expect(empty).toEqual([]);
  });

  it("CR-211 refuses a field a list does not have", async () => {
    const { as } = await launchedCampaign();
    for (const path of ["/v1/companies", "/v1/mailboxes"])
      expect((await send("GET", `${path}?fields=name,secret`, as)).status, path).toBe(400);
  });
});
