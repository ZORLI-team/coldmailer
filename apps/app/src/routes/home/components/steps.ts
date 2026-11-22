/**
 * Home's getting-started steps (T-092, CR-114; boards Main and MobileHome),
 * worked out from what the server answers: a step is done when the
 * workspace has what it asks for, never because the browser remembers a
 * click. A read that fails leaves its step unchecked, with the reason.
 */
import type { Schemas } from "@ce/client";
import { ht, type HomeKey } from "./messages.ts";

export type StepId =
  "mailbox" | "domain" | "offer" | "persona" | "sequence" | "companies" | "campaign";

export type StepStatus = "done" | "todo" | "waiting" | "unknown";

/** Where a step's button goes: a screen of the app. */
export type StepLink =
  | {
      to:
        | "/mailboxes"
        | "/mailboxes/connect"
        | "/mailboxes/domains"
        | "/offers"
        | "/offers/new"
        | "/personas"
        | "/personas/new"
        | "/sequences"
        | "/sequences/new"
        | "/companies"
        | "/companies/import"
        | "/campaigns"
        | "/campaigns/new";
    }
  | { to: "/campaigns/$id"; id: string };

export interface HomeStep {
  id: StepId;
  number: number;
  title: string;
  status: StepStatus;
  detail: string;
  /** The button's words and where it goes. */
  action: { label: string; link: StepLink };
  /** The exact prompt for an agent to do this step. */
  prompt: string;
}

/** What one read answered, as React Query holds it. */
export interface Read<T> {
  isPending: boolean;
  isError: boolean;
  data: T | undefined;
  error: { message: string } | null;
}

export interface StepReads {
  mailboxes: Read<Schemas.MailboxList>;
  domains: Read<Schemas.SendingDomainList>;
  offers: Read<Schemas.OfferPage>;
  personas: Read<Schemas.PersonaPage>;
  sequences: Read<Schemas.SequencePage>;
  companies: Read<Schemas.CompanyPage>;
  campaigns: Read<readonly Schemas.CampaignSummary[]>;
}

/** Every read has answered, one way or the other. */
export function allAnswered(reads: StepReads): boolean {
  return Object.values(reads).every((read: Read<unknown>) => !read.isPending);
}

const PROVIDER: Record<Schemas.Mailbox["provider"], HomeKey> = {
  google: "provider.google",
  microsoft: "provider.microsoft",
  smtp: "provider.smtp",
};

const SENDS: ReadonlySet<Schemas.Mailbox["status"]> = new Set(["connected", "degraded"]);

interface Outcome {
  status: StepStatus;
  detail: string;
  link?: StepLink;
  label?: string;
}

/** The domain of the first mailbox, a likely sending domain and product site. */
function mailboxDomain(reads: StepReads): string | null {
  const address = reads.mailboxes.data?.items[0]?.address;
  const at = address?.lastIndexOf("@") ?? -1;
  return address === undefined || at < 0 ? null : address.slice(at + 1);
}

function mailboxStep(list: Schemas.MailboxList): Outcome {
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

function domainStep(list: Schemas.SendingDomainList): Outcome {
  // The main domain never sends cold email, so it does not count (CR-123, UI-3).
  const cold = list.items.filter((domain) => !domain.main);
  const passing = cold.find((domain) => domain.status === "passing");
  if (passing !== undefined)
    return { status: "done", detail: ht("step.domain.done", { domain: passing.domain }) };
  const added = cold[0];
  if (added !== undefined)
    return { status: "waiting", detail: ht("step.domain.pending", { domain: added.domain }) };
  const main = list.items[0];
  if (main === undefined) return { status: "todo", detail: ht("step.domain.todo") };
  return { status: "waiting", detail: ht("step.domain.main", { domain: main.domain }) };
}

function namedStep(page: { items: readonly { name: string }[] }, todo: HomeKey): Outcome {
  const first = page.items[0];
  return first === undefined
    ? { status: "todo", detail: ht(todo) }
    : { status: "done", detail: first.name };
}

function companiesStep(page: Schemas.CompanyPage): Outcome {
  if (page.items.length === 0) return { status: "todo", detail: ht("step.companies.todo") };
  const key = page.next === null ? "step.companies.done" : "step.companies.doneMore";
  return { status: "done", detail: ht(key, { count: page.items.length }) };
}

function campaignStep(campaigns: readonly Schemas.CampaignSummary[]): Outcome {
  const launched = campaigns.find((campaign) => campaign.launchedAt !== null);
  if (launched !== undefined)
    return { status: "done", detail: ht("step.campaign.done", { name: launched.name }) };
  const draft = campaigns.find((campaign) => campaign.status === "draft");
  if (draft === undefined) return { status: "todo", detail: ht("step.campaign.todo") };
  return {
    status: "waiting",
    detail: ht("step.campaign.draft", { name: draft.name }),
    link: { to: "/campaigns/$id", id: draft.id },
    label: ht("step.campaign.review"),
  };
}

function outcomeOf<T>(read: Read<T>, decide: (data: T) => Outcome): Outcome {
  if (read.data !== undefined) return decide(read.data);
  return {
    status: "unknown",
    detail: ht("problem", { message: read.error?.message ?? "" }),
  };
}

interface Definition {
  id: StepId;
  title: HomeKey;
  action: HomeKey;
  /** Where the button goes before the step is done, and once it is. */
  start: StepLink;
  open: StepLink;
  outcome: (reads: StepReads) => Outcome;
  prompt: (reads: StepReads) => string;
}

const DEFINITIONS: readonly Definition[] = [
  {
    id: "mailbox",
    title: "step.mailbox",
    action: "step.mailbox.action",
    start: { to: "/mailboxes/connect" },
    open: { to: "/mailboxes" },
    outcome: (reads) => outcomeOf(reads.mailboxes, mailboxStep),
    prompt: () => ht("prompt.mailbox"),
  },
  {
    id: "domain",
    title: "step.domain",
    action: "step.domain.action",
    start: { to: "/mailboxes/domains" },
    open: { to: "/mailboxes/domains" },
    outcome: (reads) => outcomeOf(reads.domains, domainStep),
    prompt: (reads) => {
      const domain = reads.domains.data?.suggestions[0] ?? mailboxDomain(reads);
      return domain === null ? ht("prompt.domain.any") : ht("prompt.domain", { domain });
    },
  },
  {
    id: "offer",
    title: "step.offer",
    action: "step.offer.action",
    start: { to: "/offers/new" },
    open: { to: "/offers" },
    outcome: (reads) => outcomeOf(reads.offers, (page) => namedStep(page, "step.offer.todo")),
    prompt: (reads) => {
      const domain = reads.domains.data?.mainDomain ?? mailboxDomain(reads);
      return domain === null
        ? ht("prompt.offer.any")
        : ht("prompt.offer", { site: `https://${domain}` });
    },
  },
  {
    id: "persona",
    title: "step.persona",
    action: "step.persona.action",
    start: { to: "/personas/new" },
    open: { to: "/personas" },
    outcome: (reads) => outcomeOf(reads.personas, (page) => namedStep(page, "step.persona.todo")),
    prompt: () => ht("prompt.persona"),
  },
  {
    id: "sequence",
    title: "step.sequence",
    action: "step.sequence.action",
    start: { to: "/sequences/new" },
    open: { to: "/sequences" },
    outcome: (reads) => outcomeOf(reads.sequences, (page) => namedStep(page, "step.sequence.todo")),
    prompt: () => ht("prompt.sequence"),
  },
  {
    id: "companies",
    title: "step.companies",
    action: "step.companies.action",
    start: { to: "/companies/import" },
    open: { to: "/companies" },
    outcome: (reads) => outcomeOf(reads.companies, companiesStep),
    prompt: () => ht("prompt.companies"),
  },
  {
    id: "campaign",
    title: "step.campaign",
    action: "step.campaign.action",
    start: { to: "/campaigns/new" },
    open: { to: "/campaigns" },
    outcome: (reads) => outcomeOf(reads.campaigns, campaignStep),
    prompt: () => ht("prompt.campaign"),
  },
];

export const STEP_COUNT = DEFINITIONS.length;

export function homeSteps(reads: StepReads): HomeStep[] {
  return DEFINITIONS.map((definition, index) => {
    const outcome = definition.outcome(reads);
    const done = outcome.status === "done";
    return {
      id: definition.id,
      number: index + 1,
      title: ht(definition.title),
      status: outcome.status,
      detail: outcome.detail,
      action: {
        label: outcome.label ?? ht(done ? "open" : definition.action),
        link: outcome.link ?? (done ? definition.open : definition.start),
      },
      prompt: definition.prompt(reads),
    };
  });
}

/** The first step still to do; then one that could not be checked; null when all are done. */
export function nextStep(steps: readonly HomeStep[]): HomeStep | null {
  return (
    steps.find((step) => step.status === "todo" || step.status === "waiting") ??
    steps.find((step) => step.status === "unknown") ??
    null
  );
}

/** Any campaign is sending now: Home offers Pause all sending. */
export function anySending(campaigns: readonly Schemas.CampaignSummary[] | undefined): boolean {
  return campaigns?.some((campaign) => campaign.status === "active") ?? false;
}
