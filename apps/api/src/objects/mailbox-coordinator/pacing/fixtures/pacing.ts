/**
 * Pacing test helpers over the coordinator's harness (`../../fixtures/`):
 * a coordinator for a mailbox without tokens (as an SMTP and IMAP mailbox
 * has), the alarm's time, a morning to start a day of sends on, and a
 * catch-up sync that records what it was asked. Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_HOUR } from "@ce/core/time";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterAll, afterEach } from "vitest";
import { coordinatorFor } from "../../client.ts";
import { clock } from "../../fixtures/coordinator.ts";
import { catchUpSyncs, type CatchUpRequest } from "../catch-up.ts";
import { dayOf } from "../slots.ts";

const MORNING_HOURS = 9;

/** Moves the clock to 09:00 UTC of the next day, so a day of sends fits before midnight. */
export function nextMorning(): number {
  clock.set((dayOf(clock.now()) + 1) * MS_PER_DAY + MORNING_HOURS * MS_PER_HOUR);
  return clock.now();
}

/** A mailbox with no tokens to track (SMTP and IMAP), and its coordinator. */
export function untrackedMailbox(workspaceId: Id<"ws">) {
  const mailboxId = newId("mbx");
  return { mailboxId, workspaceId, stub: coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId) };
}

/** The ids a coordinator call names its mailbox by. */
export function idsOf(mailbox: { mailboxId: Id<"mbx">; workspaceId: Id<"ws"> }) {
  return { mailboxId: mailbox.mailboxId, workspaceId: mailbox.workspaceId };
}

/** When the coordinator's alarm is set to fire, or null. */
export async function alarmOf(stub: ReturnType<typeof coordinatorFor>): Promise<number | null> {
  return await runInDurableObject(stub, (_instance, state) => state.storage.getAlarm());
}

export interface RecordedCatchUp {
  readonly mailboxId: Id<"mbx">;
  readonly workspaceId: Id<"ws">;
  readonly correlationId: string;
  readonly at: number;
  readonly token: unknown;
}

/** A catch-up sync that records each run (and its access token answer); `fail` makes it throw. */
export function recordingCatchUp() {
  const runs: RecordedCatchUp[] = [];
  const control = { fail: null as Error | null };
  const remove = catchUpSyncs.define({
    name: "test-recording",
    async run(request: CatchUpRequest) {
      const answer = await request.accessToken();
      runs.push({
        mailboxId: request.mailboxId,
        workspaceId: request.workspaceId,
        correlationId: request.correlationId,
        at: request.runtime.now(),
        token: answer.ok ? answer.accessToken : answer.reason,
      });
      if (control.fail !== null) throw control.fail;
    },
  });
  afterEach(() => {
    runs.length = 0;
    control.fail = null;
  });
  afterAll(remove);
  return { runs, control };
}
