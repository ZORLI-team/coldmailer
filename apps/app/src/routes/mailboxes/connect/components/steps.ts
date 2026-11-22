/**
 * The connect a mailbox wizard's steps (T-093, CR-114; board
 * MailboxWizard): the provider, its sign-in (or the SMTP and IMAP form),
 * then the connected mailbox and how its sending ramps up. Where a person
 * stands comes from the page's address, which the provider's return writes
 * (`connected`, `problem`) once the server has saved the mailbox, never
 * from browser storage.
 */
import type { WizardStep } from "../../../../components/wizard/steps.ts";
import { mt } from "./messages.ts";

export type Provider = "google" | "microsoft" | "smtp";
export type StepId = "provider" | "signin" | "ready";

export interface ConnectSearch {
  provider?: Provider | undefined;
  connected?: string | undefined;
  reconnected?: string | undefined;
  problem?: string | undefined;
}

export function connectSteps(search: ConnectSearch): WizardStep<StepId>[] {
  const connected = search.connected !== undefined;
  return [
    {
      id: "provider",
      title: mt("step.provider"),
      done: connected || search.provider !== undefined,
    },
    {
      id: "signin",
      title: search.provider === "smtp" ? mt("step.servers") : mt("step.signin"),
      done: connected,
    },
    { id: "ready", title: mt("step.ready"), done: connected },
  ];
}

/** The step to show: the ready step once connected, the sign-in once a provider is picked. */
export function placeOf(search: ConnectSearch): StepId {
  if (search.connected !== undefined) return "ready";
  return search.provider === undefined ? "provider" : "signin";
}
