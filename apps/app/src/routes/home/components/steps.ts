/**
 * Home's getting-started steps (T-092, CR-114, CR-126; boards Main and
 * MobileHome), worked out from what the server answers (step-outcomes.ts).
 * Each step says why it matters, about how long it takes and what to have
 * ready, has a button to the screen that does it, and the exact prompt for
 * an agent.
 */
import { CALIBRATION_SAMPLE_SIZE } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import { KEEP_RUNNING } from "../../../components/layout/app-nav.tsx";
import { ht, type HomeKey } from "./messages.ts";
import {
  agentStep,
  calibrationStep,
  campaignStep,
  companiesStep,
  domainStep,
  mailboxDomain,
  mailboxStep,
  namedStep,
  outcomeOf,
  scheduleStep,
} from "./step-outcomes.ts";
import type { HomeStep, Outcome, Read, StepId, StepLink, StepReads } from "./step-types.ts";

export type {
  HomeStep,
  Read,
  StepGuide,
  StepId,
  StepLink,
  StepReads,
  StepStatus,
} from "./step-types.ts";

/** Every read has answered, one way or the other. */
export function allAnswered(reads: StepReads): boolean {
  return Object.values(reads).every((read: Read<unknown>) => !read.isPending);
}

type StepKey =
  "agent" | "mailbox" | "domain" | "offer" | "persona" | "sequence" | "companies" | "schedule";

interface Definition {
  id: StepId;
  /** Where the button goes before the step is done, and once it is. */
  start: StepLink;
  open: StepLink;
  outcome: (reads: StepReads) => Outcome;
  prompt: (reads: StepReads) => string;
}

const DEFINITIONS: readonly Definition[] = [
  {
    // First: every step after it can be handed to the agent (CR-186).
    id: "agent",
    start: { to: APP_ROUTES.connectAgent },
    open: { to: APP_ROUTES.tasks },
    outcome: (reads) => outcomeOf(reads.agents, agentStep),
    prompt: () => ht("prompt.agent"),
  },
  {
    id: "mailbox",
    start: { to: APP_ROUTES.connectMailbox },
    open: { to: APP_ROUTES.mailboxes },
    outcome: (reads) => outcomeOf(reads.mailboxes, mailboxStep),
    prompt: () => ht("prompt.mailbox"),
  },
  {
    id: "domain",
    start: { to: APP_ROUTES.domains },
    open: { to: APP_ROUTES.domains },
    outcome: (reads) => outcomeOf(reads.domains, domainStep),
    prompt: (reads) => {
      const domain = reads.domains.data?.suggestions[0] ?? mailboxDomain(reads);
      return domain === null ? ht("prompt.domain.any") : ht("prompt.domain", { domain });
    },
  },
  {
    id: "offer",
    start: { to: APP_ROUTES.newOffer },
    open: { to: APP_ROUTES.offers },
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
    start: { to: APP_ROUTES.newPersona },
    open: { to: APP_ROUTES.personas },
    outcome: (reads) => outcomeOf(reads.personas, (page) => namedStep(page, "step.persona.todo")),
    prompt: () => ht("prompt.persona"),
  },
  {
    id: "sequence",
    start: { to: APP_ROUTES.newSequence },
    open: { to: APP_ROUTES.sequences },
    outcome: (reads) => outcomeOf(reads.sequences, (page) => namedStep(page, "step.sequence.todo")),
    prompt: () => ht("prompt.sequence"),
  },
  {
    id: "companies",
    start: { to: APP_ROUTES.importCompanies },
    open: { to: APP_ROUTES.companies },
    outcome: (reads) => outcomeOf(reads.companies, companiesStep),
    prompt: () => ht("prompt.companies"),
  },
  {
    // Once there are companies, research and first emails wait for an agent (CR-253).
    id: "schedule",
    start: { to: APP_ROUTES.connectAgent, hash: KEEP_RUNNING },
    open: { to: APP_ROUTES.connectAgent, hash: KEEP_RUNNING },
    outcome: (reads) => outcomeOf(reads.agents, scheduleStep),
    prompt: () => ht("prompt.schedule"),
  },
  {
    id: "calibrate",
    start: { to: APP_ROUTES.personas },
    open: { to: APP_ROUTES.personas },
    outcome: (reads) =>
      outcomeOf(reads.personas, () => outcomeOf(reads.calibration, () => calibrationStep(reads))),
    prompt: (reads) => {
      const name = reads.personas.data?.items[0]?.name;
      return name === undefined
        ? ht("prompt.calibrate.any", { size: CALIBRATION_SAMPLE_SIZE })
        : ht("prompt.calibrate", { name, size: CALIBRATION_SAMPLE_SIZE });
    },
  },
  {
    id: "campaign",
    start: { to: APP_ROUTES.newCampaign },
    open: { to: APP_ROUTES.campaigns },
    outcome: (reads) => outcomeOf(reads.campaigns, campaignStep),
    prompt: () => ht("prompt.campaign"),
  },
];

export const STEP_COUNT = DEFINITIONS.length;

/** A step's own message, such as `step.offer.why`. */
function word(id: StepId, part: "" | ".action" | ".why" | ".time" | ".ready"): string {
  const key: `step.${StepKey | "calibrate" | "campaign"}${typeof part}` = `step.${id}${part}`;
  return ht(key satisfies HomeKey, { size: CALIBRATION_SAMPLE_SIZE });
}

export function homeSteps(reads: StepReads): HomeStep[] {
  return DEFINITIONS.map((definition, index) => {
    const outcome = definition.outcome(reads);
    const done = outcome.status === "done";
    return {
      id: definition.id,
      number: index + 1,
      title: word(definition.id, ""),
      status: outcome.status,
      detail: outcome.detail,
      action: {
        label: outcome.label ?? (done ? ht("open") : word(definition.id, ".action")),
        link: outcome.link ?? (done ? definition.open : definition.start),
      },
      prompt: outcome.prompt ?? definition.prompt(reads),
      guide: {
        why: word(definition.id, ".why"),
        time: word(definition.id, ".time"),
        ready: word(definition.id, ".ready"),
      },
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
