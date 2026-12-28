/** Home's step shapes (T-092, CR-126): what a step is, and what the server answered. */
import type { Schemas } from "@ce/client";

export type StepId =
  | "agent"
  | "mailbox"
  | "domain"
  | "offer"
  | "persona"
  | "sequence"
  | "companies"
  | "schedule"
  | "calibrate"
  | "campaign";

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
        | "/campaigns/new"
        | "/settings/connect-agent"
        | "/tasks";
      /** The part of the screen to land on. */
      hash?: string;
    }
  | { to: "/campaigns/$id"; id: string }
  | { to: "/personas/$id"; id: string; hash?: string };

/** Why a step matters, about how long it takes, and what to have ready (CR-126). */
export interface StepGuide {
  why: string;
  time: string;
  ready: string;
}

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
  guide: StepGuide;
}

/** What one read answered, as React Query holds it. */
export interface Read<T> {
  isPending: boolean;
  isError: boolean;
  data: T | undefined;
  error: { message: string } | null;
}

export interface StepReads {
  agents: Read<Schemas.TaskAgents>;
  mailboxes: Read<Schemas.MailboxList>;
  domains: Read<Schemas.SendingDomainList>;
  offers: Read<Schemas.OfferPage>;
  personas: Read<Schemas.PersonaPage>;
  sequences: Read<Schemas.SequencePage>;
  companies: Read<Schemas.CompanyPage>;
  /** The first persona's calibration; null when there is no persona yet. */
  calibration: Read<Schemas.Calibration | null>;
  campaigns: Read<{ items: readonly Schemas.CampaignSummary[] }>;
}

export interface Outcome {
  status: StepStatus;
  detail: string;
  link?: StepLink;
  label?: string;
  /** The agent's prompt, when it differs from the step's first one. */
  prompt?: string;
}
