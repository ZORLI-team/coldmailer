/**
 * The demo's results (T-054): three weeks of the "Agency finance leads"
 * campaign as results' handlers would have counted them, weekdays only,
 * about 8% replied and a third of those positive, a few unsubscribes, split
 * over three angles, two subject lines, the sequence's three steps and the pool's two
 * mailboxes, with the reply drafts and researched first emails the
 * demo agent wrote and how many went out unedited. The example's five
 * threads are its enrolments that replied to the first email, so their
 * numbers open real threads; the rest of the history is counters only.
 * Today's sends also count toward the sending domain's volume. Results are
 * worked out from events in the product; the seed writes their rows
 * directly. Rewritten on every seed (the workspace's results start over).
 */
import { createIdFactory, type Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import {
  resultCounts,
  resultDrafts,
  resultEnrollments,
  resultSends,
  type NewRow,
  type ScopedQuery,
} from "@ce/db";
import { DEMO_EPOCH } from "./build.ts";
import { demoCampaignId, demoCampaignSequenceId } from "./campaigns-writer.ts";
import { teamMailboxId } from "./team-mailboxes-writer.ts";
import { demoMailboxId, type DemoWriteContext, type DemoWriter } from "./writers.ts";

/** How many days of history the demo shows. */
const DEMO_HISTORY_LENGTH = 21;
/** Who wrote its emails: the demo agent (`<provider>/<agent>`). */
const WRITER = "agent/Claude";
/** The angles the campaign's researched first emails were written around. */
export const DEMO_ANGLES = [
  "Hiring a billing role",
  "Many monthly retainers",
  "Accounting tool named on site",
] as const;
/** The A/B lines of the campaign's first email, as written in its sequence. */
export const DEMO_SUBJECTS = [
  "{{company_name}}'s retainer invoices",
  "Who chases invoices at {{company_name}}?",
] as const;
const STEPS = [1, 1, 1, 2, 2, 3];
const SATURDAY = 6;

/** Why they were written when they were (CR-189). */
const DEMO_REASONS = ["seen_in_their_work", "something_changed", "uses_a_tool"] as const;

type Counts = Omit<NewRow<typeof resultCounts>, "campaign" | "day" | "dimension" | "key" | "label">;
type CountKey = { dimension: string; key: string; label: string | null };

/** The id of the demo enrolment of thread `index`: the same on every run. */
export function demoResultEnrollmentId(index: number): Id<"enr"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(60 + index) })(
    "enr",
  );
}

const dayOf = (time: number) => new Date(time).toISOString().slice(0, "YYYY-MM-DD".length);
const keyOf = (text: string) => text.toLowerCase();

class Tally {
  readonly rows = new Map<string, CountKey & { day: string; campaign: string } & Counts>();

  add(day: string, keys: readonly CountKey[], change: Partial<Counts>, allOnly = false) {
    for (const campaign of allOnly ? ["*"] : ["*", demoCampaignId()])
      for (const key of keys) {
        const id = `${campaign}|${day}|${key.dimension}|${key.key}`;
        const row = this.rows.get(id) ?? {
          ...key,
          day,
          campaign,
          sent: 0,
          contacted: 0,
          replied: 0,
          positive: 0,
          unsubscribed: 0,
          bounced: 0,
          drafts: 0,
          unedited: 0,
        };
        for (const [field, value] of Object.entries(change) as [keyof Counts, number][])
          row[field] += value;
        this.rows.set(id, row);
      }
  }
}

/** Every send of the history, counted toward its groups on its day. */
function history(context: DemoWriteContext, tally: Tally): void {
  const { data, now } = context;
  const pool = [demoMailboxId(), demoMailboxId(), teamMailboxId(4)];
  const domain = data.sender.email.slice(data.sender.email.lastIndexOf("@") + 1).toLowerCase();
  let n = 0;
  for (let ago = DEMO_HISTORY_LENGTH - 1; ago >= 0; ago -= 1) {
    const time = now - ago * MS_PER_DAY;
    const weekday = new Date(time).getUTCDay();
    if (weekday === 0 || weekday === SATURDAY) continue;
    const day = dayOf(time);
    const sends = 14 + ((ago * 7) % 9);
    for (let each = 0; each < sends; each += 1, n += 1) {
      const angle = DEMO_ANGLES[(n * 7) % 10 < 4 ? 0 : (n * 7) % 10 < 7 ? 1 : 2];
      const subject = DEMO_SUBJECTS[(n * 5) % 7 < 4 ? 0 : 1];
      const step = STEPS[n % STEPS.length] ?? 1;
      const keys: CountKey[] = [
        { dimension: "total", key: "all", label: null },
        { dimension: "persona", key: data.persona.id, label: null },
        { dimension: "angle", key: keyOf(angle), label: angle },
        { dimension: "why_now", key: DEMO_REASONS[n % 5 < 2 ? 0 : n % 5 < 4 ? 1 : 2], label: null },
        { dimension: "subject", key: keyOf(subject), label: subject },
        { dimension: "step", key: String(step), label: null },
        { dimension: "mailbox", key: pool[n % pool.length] ?? demoMailboxId(), label: null },
      ];
      const replied = (n * 37) % 100 < 8;
      const positive = replied && (n * 11) % 3 === 0;
      tally.add(day, keys, {
        sent: 1,
        contacted: Number(step === 1),
        replied: Number(replied),
        positive: Number(positive),
        unsubscribed: Number((n * 53) % 160 === 0),
        bounced: Number((n * 41) % 90 === 0),
      });
      if (ago === 0)
        tally.add(day, [{ dimension: "domain", key: domain, label: null }], { sent: 1 }, true);
      if (replied)
        tally.add(day, [{ dimension: "model", key: `reply:${WRITER}`, label: null }], {
          drafts: 1,
          unedited: Number(n % 2 === 0),
        });
      if (step === 1 && n % 2 === 0)
        tally.add(day, [{ dimension: "model", key: `first_email:${WRITER}`, label: null }], {
          drafts: 1,
          unedited: Number((n * 13) % 10 < 7),
        });
    }
  }
}

/**
 * How far to move the example threads' fixed dates so the newest lands a day
 * before `now`: the counters are written relative to `now`, and without this
 * the threads fell out of the results' default period weeks after the dates
 * in threads.ts, so a number opened an empty list.
 */
function threadShift(context: DemoWriteContext): number {
  const times = context.data.threads.flatMap((thread) =>
    thread.messages.map((message) => Date.parse(message.sentAt)),
  );
  const newest = Math.max(...times);
  return Number.isFinite(newest) ? Math.max(0, context.now - MS_PER_DAY - newest) : 0;
}

/** The example's threads: enrolments of the campaign whose first email got the reply. */
function threadRows(context: DemoWriteContext) {
  const { data } = context;
  const shift = threadShift(context);
  const at = (time: string | undefined) => Date.parse(time ?? "") + shift;
  return data.threads.map((thread, index) => {
    const first = thread.messages.find((message) => message.direction === "outbound");
    const reply = thread.messages.find((message) => message.direction === "inbound");
    const angle = DEMO_ANGLES[index % DEMO_ANGLES.length] ?? "";
    const isReply = thread.intent !== "out_of_office";
    const enrollmentId = demoResultEnrollmentId(index);
    const sentAt = at(first?.sentAt ?? reply?.sentAt);
    const groups = {
      campaignId: demoCampaignId(),
      personaId: data.persona.id,
      angleKey: keyOf(angle),
      angleModel: WRITER,
    };
    return {
      enrollment: {
        enrollmentId,
        sequenceId: demoCampaignSequenceId(),
        ...groups,
        contactId: thread.contactId,
        companyId: thread.companyId,
        angleLabel: angle,
        threadId: thread.id,
        replied: isReply,
        positive: thread.intent === "interested",
        unsubscribed: false,
        intent: thread.intent,
        labelMessageId: reply?.id ?? null,
        replyPosition: isReply ? 1 : null,
        replyMailboxId: isReply ? demoMailboxId() : null,
        repliedAt: isReply && reply !== undefined ? at(reply.sentAt) : null,
        unsubscribedAt: null,
        enrolledAt: sentAt,
      },
      send:
        first === undefined
          ? null
          : {
              messageId: first.id,
              enrollmentId,
              position: 1,
              mailboxId: demoMailboxId(),
              domain: first.from.email.slice(first.from.email.lastIndexOf("@") + 1).toLowerCase(),
              ...groups,
              sentAt,
            },
    };
  });
}

export const resultsWriter: DemoWriter = {
  name: "results",
  write(context: DemoWriteContext) {
    const workspace = context.db.forWorkspace(context.workspaceId);
    const tally = new Tally();
    history(context, tally);
    const threads = threadRows(context);
    const sends = threads.flatMap((thread) => (thread.send === null ? [] : [thread.send]));
    const queries: ScopedQuery<unknown>[] = [
      workspace.delete(resultCounts),
      workspace.delete(resultDrafts),
      workspace.delete(resultSends),
      workspace.delete(resultEnrollments),
      ...threads.map((thread) => workspace.insert(resultEnrollments, thread.enrollment)),
      ...sends.map((send) => workspace.insert(resultSends, send)),
      ...[...tally.rows.values()].map((row) => workspace.insert(resultCounts, row)),
    ];
    for (const query of queries) context.uow.add(query);
    return threads.length + sends.length + tally.rows.size;
  },
};
