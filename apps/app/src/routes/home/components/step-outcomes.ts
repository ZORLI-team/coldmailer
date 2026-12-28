/**
 * Each Home step's state from what the server answered (T-092, CR-126): a
 * step is done when the workspace has what it asks for, never because the
 * browser remembers a click. A read that fails leaves its step unchecked.
 */
import type { Schemas } from "@ce/client";
import { CALIBRATION_SAMPLE_SIZE } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import { formatAgeOrDate } from "../../../lib/format.ts";
import { ht, type HomeKey } from "./messages.ts";
import type { Outcome, Read, StepReads } from "./step-types.ts";

const PROVIDER: Record<Schemas.Mailbox["provider"], HomeKey> = {
  google: "provider.google",
  microsoft: "provider.microsoft",
  smtp: "provider.smtp",
};

const SENDS: ReadonlySet<Schemas.Mailbox["status"]> = new Set(["connected", "degraded"]);

/** Done once an agent asked for work: a sign-in alone does none of it (CR-186). */
export function agentStep({ connected }: Schemas.TaskAgents): Outcome {
  return connected
    ? { status: "done", detail: ht("step.agent.done") }
    : { status: "todo", detail: ht("step.agent.todo") };
}

/** Done once a run that a schedule started asked for work (CR-253). */
export function scheduleStep({ lastScheduledAt }: Schemas.TaskAgents): Outcome {
  return lastScheduledAt === null
    ? { status: "todo", detail: ht("step.schedule.todo") }
    : {
        status: "done",
        detail: ht("step.schedule.done", { age: formatAgeOrDate(lastScheduledAt) }),
      };
}

/** The domain of the first mailbox, a likely sending domain and product site. */
export function mailboxDomain(reads: StepReads): string | null {
  const address = reads.mailboxes.data?.items[0]?.address;
  const at = address?.lastIndexOf("@") ?? -1;
  return address === undefined || at < 0 ? null : address.slice(at + 1);
}

export function mailboxStep(list: Schemas.MailboxList): Outcome {
  const sending = list.items.filter((mailbox) => SENDS.has(mailbox.status));
  const first = sending[0];
  if (first !== undefined) {
    const values = {
      address: first.address,
      provider: ht(PROVIDER[first.provider]),
      count: sending.length - 1,
    };
    return {
      status: "done",
      detail: ht(sending.length > 1 ? "step.mailbox.doneMore" : "step.mailbox.done", values),
    };
  }
  const stuck = list.items[0];
  if (stuck === undefined) return { status: "todo", detail: ht("step.mailbox.todo") };
  return { status: "waiting", detail: ht("step.mailbox.reconnect", { address: stuck.address }) };
}

export function domainStep(list: Schemas.SendingDomainList): Outcome {
  // The main domain never sends cold email, so it does not count (CR-123, UI-3).
  const cold = list.items.filter((domain) => !domain.main);
  const passing = cold.find((domain) => domain.status === "passing");
  if (passing !== undefined)
    return { status: "done", detail: ht("step.domain.done", { domain: passing.domain }) };
  const added = cold[0];
  if (added !== undefined)
    return {
      status: "waiting",
      detail: ht(added.status === "failing" ? "step.domain.failing" : "step.domain.pending", {
        domain: added.domain,
      }),
      // The domain is there: send the person to its records, not to add it again (CR-150).
      link: { to: APP_ROUTES.domains, hash: "records-to-fix" },
      label: ht("step.domain.fix"),
      prompt: ht("prompt.domain.fix", { domain: added.domain }),
    };
  const main = list.items[0];
  if (main === undefined) return { status: "todo", detail: ht("step.domain.todo") };
  return { status: "waiting", detail: ht("step.domain.main", { domain: main.domain }) };
}

export function namedStep(page: { items: readonly { name: string }[] }, todo: HomeKey): Outcome {
  const first = page.items[0];
  return first === undefined
    ? { status: "todo", detail: ht(todo) }
    : { status: "done", detail: first.name };
}

export function companiesStep(page: Schemas.CompanyPage): Outcome {
  if (page.items.length === 0) return { status: "todo", detail: ht("step.companies.todo") };
  const key = page.nextCursor === null ? "step.companies.done" : "step.companies.doneMore";
  return { status: "done", detail: ht(key, { count: page.items.length }) };
}

/**
 * Calibration (CR-126): research a sample of companies with the first
 * persona and mark each a fit or not. Done once every sample company is
 * marked; waiting while some are not.
 */
export function calibrationStep(reads: StepReads): Outcome {
  const persona = reads.personas.data?.items[0];
  const answer = reads.calibration.data;
  if (persona === undefined || answer === null || answer === undefined)
    return { status: "todo", detail: ht("step.calibrate.todo", { size: CALIBRATION_SAMPLE_SIZE }) };
  const link = { to: APP_ROUTES.persona, id: persona.id, hash: "calibration" } as const;
  const run = answer.calibration;
  if (run === null || run.sample.length === 0)
    return {
      status: "todo",
      detail: ht("step.calibrate.persona", { name: persona.name, size: CALIBRATION_SAMPLE_SIZE }),
      link,
      label: ht("step.calibrate.action"),
    };
  const size = run.sample.length;
  if (run.rated >= size)
    return { status: "done", detail: ht("step.calibrate.done", { name: persona.name, size }) };
  return {
    status: "waiting",
    detail: ht("step.calibrate.rating", { rated: run.rated, size }),
    link,
    label: ht("step.calibrate.continue"),
  };
}

export function campaignStep(list: { items: readonly Schemas.CampaignSummary[] }): Outcome {
  const launched = list.items.find((campaign) => campaign.launchedAt !== null);
  if (launched !== undefined)
    return { status: "done", detail: ht("step.campaign.done", { name: launched.name }) };
  const draft = list.items.find((campaign) => campaign.status === "draft");
  if (draft === undefined) return { status: "todo", detail: ht("step.campaign.todo") };
  return {
    status: "waiting",
    detail: ht("step.campaign.draft", { name: draft.name }),
    link: { to: APP_ROUTES.campaign, id: draft.id },
    label: ht("step.campaign.review"),
  };
}

export function outcomeOf<T>(read: Read<T>, decide: (data: T) => Outcome): Outcome {
  if (read.data !== undefined) return decide(read.data);
  return { status: "unknown", detail: ht("problem") };
}
