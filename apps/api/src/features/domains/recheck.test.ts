// T-028: the daily recheck (AC-F022-2) run by the every-minute Cron
// Trigger, on local D1 with a fake clock and the fake resolver.
import {
  DOMAIN_CHECKS_PER_SWEEP,
  DOMAIN_INCONCLUSIVE_RECHECK_MINUTES,
  DOMAIN_RECHECK_HOURS,
} from "@ce/core/constants";
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_MINUTE } from "@ce/core/time";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { CRON_JOBS, runCron } from "../../cron/index.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import {
  clearSchedule,
  clock,
  dns,
  domainRowsOf,
  mailboxAt,
  member,
  passingGoogleDomain,
  provisionedWorkspace,
  send,
  uniqueDomain,
  useDomainsApi,
  type As,
} from "./fixtures/domains-api.ts";
import { recheckDueDomains } from "./recheck.ts";

useDomainsApi();

const HOUR = 60 * MS_PER_MINUTE;
const logs: string[] = [];
const runtime = () => createEventRuntime(env, { now: () => clock.now() });
const run = () =>
  recheckDueDomains(
    runtime(),
    createLogger({ correlationId: newId("cor"), sink: (_level, line) => logs.push(line) }),
    dns.fetch,
  );

async function added(as: As, domain: string) {
  passingGoogleDomain(dns, domain);
  const response = await send("POST", "/v1/domains", as, { domain });
  expect(response.status).toBe(201);
  return (await response.json<{ domain: { id: string } }>()).domain.id;
}

const dailyEvents = async (workspaceId: Id<"ws">) =>
  (await domainRowsOf(workspaceId)).events.filter(
    (event) =>
      event.type === "domain.failed" || (event.payload as { trigger: string }).trigger === "daily",
  );

describe("the daily recheck", () => {
  it("AC-F022-2 checks every domain again after DOMAIN_RECHECK_HOURS, as `system`, and pauses one that breaks", async () => {
    await clearSchedule();
    const { workspaceId } = await provisionedWorkspace();
    const domain = uniqueDomain();
    const mailboxId = await mailboxAt(workspaceId, `sam@${domain}`);
    const id = await added(member(workspaceId), domain);
    const [scheduled] = (await domainRowsOf(workspaceId)).schedule;
    expect(scheduled?.dueAt).toBe(clock.now() + DOMAIN_RECHECK_HOURS * HOUR);
    clock.advance((DOMAIN_RECHECK_HOURS - 1) * HOUR);
    expect(await run()).toBe(0);
    expect(await dailyEvents(workspaceId)).toEqual([]);
    clock.advance(HOUR);
    expect(await run()).toBe(1);
    const [daily] = await dailyEvents(workspaceId);
    expect(daily).toMatchObject({
      actor: "system",
      payload: { domainId: id, status: "passing", trigger: "daily", failed: [] },
    });
    expect((await domainRowsOf(workspaceId)).schedule[0]?.dueAt).toBe(
      clock.now() + DOMAIN_RECHECK_HOURS * HOUR,
    );
    dns.remove(domain, "MX");
    clock.advance(DOMAIN_RECHECK_HOURS * HOUR);
    expect(await run()).toBe(1);
    const events = await dailyEvents(workspaceId);
    expect(events.map((event) => event.type)).toEqual([
      "domain.checked",
      "domain.checked",
      "domain.failed",
    ]);
    expect(events[2]?.payload).toEqual({ domainId: id, failed: ["mx"], mailboxIds: [mailboxId] });
    expect(events[2]?.causationId).toBeNull();
    expect((await domainRowsOf(workspaceId)).domains[0]?.status).toBe("failing");
  });

  it("AC-F022-2 checks at most DOMAIN_CHECKS_PER_SWEEP domains a run; the rest wait for the next", async () => {
    await clearSchedule();
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    for (let index = 0; index <= DOMAIN_CHECKS_PER_SWEEP; index += 1)
      await added(as, uniqueDomain());
    clock.advance(DOMAIN_RECHECK_HOURS * HOUR);
    expect(await run()).toBe(DOMAIN_CHECKS_PER_SWEEP);
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
  });

  it("T-028 CR-139 a failed lookup keeps the domain's status and is tried again soon; an archived workspace's domains leave the schedule", async () => {
    await clearSchedule();
    const { workspaceId, archive } = await provisionedWorkspace();
    await added(member(workspaceId), uniqueDomain());
    clock.advance(DOMAIN_RECHECK_HOURS * HOUR);
    dns.unreachable = true;
    expect(await run()).toBe(1);
    const rows = await domainRowsOf(workspaceId);
    expect(rows.domains[0]?.status).toBe("passing");
    expect(rows.events.at(-1)?.payload).toMatchObject({
      status: "inconclusive",
      failed: ["mx", "spf", "dkim", "dmarc"],
    });
    expect(rows.schedule[0]?.dueAt).toBe(
      clock.now() + DOMAIN_INCONCLUSIVE_RECHECK_MINUTES * MS_PER_MINUTE,
    );
    dns.unreachable = false;
    clock.advance(DOMAIN_INCONCLUSIVE_RECHECK_MINUTES * MS_PER_MINUTE);
    expect(await run()).toBe(1);
    expect((await domainRowsOf(workspaceId)).schedule[0]?.dueAt).toBe(
      clock.now() + DOMAIN_RECHECK_HOURS * HOUR,
    );
    await archive();
    clock.advance(DOMAIN_RECHECK_HOURS * HOUR);
    expect(await run()).toBe(0);
    expect((await domainRowsOf(workspaceId)).schedule).toEqual([]);
  });

  it("AC-F022-2 the every-minute Cron Trigger runs the recheck", async () => {
    await clearSchedule();
    expect(Object.keys(CRON_JOBS["* * * * *"] ?? {})).toContain("domain_recheck");
    const { workspaceId } = await provisionedWorkspace();
    await added(member(workspaceId), uniqueDomain());
    clock.advance(DOMAIN_RECHECK_HOURS * HOUR);
    await runCron(runtime(), "* * * * *");
    expect((await dailyEvents(workspaceId)).map((event) => event.type)).toEqual(["domain.checked"]);
  });
});
