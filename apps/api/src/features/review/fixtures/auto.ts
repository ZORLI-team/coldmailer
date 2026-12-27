/**
 * What the tests of automatic approval share (CR-241): the checklist over the
 * API, emails read by a person, and one run of the job.
 */
import {
  AUTO_APPROVE_EVERY_MINUTES,
  AUTO_APPROVE_READ_FIRST_MIN,
  AUTO_APPROVE_SCORE,
} from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { MS_PER_MINUTE } from "@ce/core/time";
import { angles, autoApprovalRules, eq } from "@ce/db";
import { env } from "cloudflare:workers";
import { afterEach, expect } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { handlerDeps, queues } from "../../sequences/fixtures/sequences.ts";
import { approveStrongEmails } from "../auto/run.ts";
import { addEmail, approve, campaignWith, enrolledIn, type Campaigning } from "./groups.ts";
import { clock, db, send } from "./review.ts";

/** Call it once in a test file: no checklist is left on for the next test. */
export function useNoChecklist(): void {
  afterEach(async () => {
    await db().forInstance().delete(autoApprovalRules);
  });
}

export const RULES = {
  enabled: true,
  minScore: AUTO_APPROVE_SCORE,
  allowGuessed: false,
  readFirst: AUTO_APPROVE_READ_FIRST_MIN,
  perDay: 25,
};
export type View = typeof RULES & {
  version: number;
  approvedToday: number;
  unsent: number;
  stopReason: string | null;
  takingBack: boolean;
  campaigns: { campaignId: string; read: number }[];
  newest: { contactId: string; waiting: boolean }[];
};

export const view = async ({ as }: Campaigning) =>
  await (await send("GET", "/v1/auto-approval", as)).json<View>();
export const save = async (each: Campaigning, over: Partial<typeof RULES> = {}) => {
  const { version } = await view(each);
  return await send("PUT", "/v1/auto-approval", each.as, { ...RULES, ...over, version });
};

export const run = async () => {
  clock.advance(AUTO_APPROVE_EVERY_MINUTES * MS_PER_MINUTE);
  const runtime = createEventRuntime(env, {
    now: () => clock.now(),
    producers: queues.producers,
  });
  const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
  return await approveStrongEmails(runtime, logger, handlerDeps());
};

export const runOf = async ({ workspaceId }: Campaigning, contactId: string) => {
  const [angle] = await db()
    .forWorkspace(workspaceId)
    .select(angles, { where: eq(angles.contactId, contactId) });
  return angle?.runId ?? "";
};

/** Reads emails of the campaign and approves each as it is. */
export async function read(each: Campaigning, emails: number = AUTO_APPROVE_READ_FIRST_MIN) {
  for (let at = 0; at < emails; at += 1) {
    const contactId = await addEmail(each);
    clock.advance(1);
    const approved = await approve(each, { contactId, runId: await runOf(each, contactId) });
    if (approved.status !== 200) throw new Error(await approved.text());
  }
}

/** A campaign whose emails were read, with the checklist on. */
export async function trusted(over: Partial<typeof RULES> = {}) {
  const each = await campaignWith(0);
  await read(each);
  expect((await save(each, over)).status).toBe(200);
  return each;
}

export const missed = async (each: Campaigning, contactId: string) => {
  const response = await send("GET", `/v1/review/${contactId}`, each.as);
  return (await response.json<{ autoApproval: { missed: string[] } | null }>()).autoApproval;
};
export const waits = async (each: Campaigning, contactId: string) =>
  (await enrolledIn(each.workspaceId, [contactId])).length === 0;
