/**
 * The setup wizard's steps and where an admin stands in them (T-091,
 * CR-114), worked out from what the server says, never from this browser:
 * the public setup status anyone may read, the full status the setup code
 * (or an instance admin's sign-in) opens, whether the app's configuration is
 * ready, and the saved deployment sections. A step that is done shows as
 * done and can be passed; the wizard resumes at the first step not done.
 * The AI agents step is optional: once the others are done, an admin who
 * skipped it (remembered in this browser) lands on the finished page.
 */
import type { Schemas } from "@ce/client";

export const STEPS = ["code", "vault", "buildbase", "admin", "webhook", "agents"] as const;
export type StepId = (typeof STEPS)[number];
export type Place = StepId | "done";

export const OPTIONAL: ReadonlySet<StepId> = new Set(["agents"]);

export interface ProgressInput {
  publicStatus: Schemas.PublicSetupStatus | undefined;
  status: Schemas.SetupStatus | null;
  /** The setup code (or SETUP_TOKEN) was accepted on this page. */
  codeAccepted: boolean;
  /** The app's configuration names BuildBase, so people can sign in. */
  ready: boolean;
  /** The person on this page is a signed-in instance admin. */
  admin: boolean;
  /** The webhook secret was saved on this page. */
  webhookSaved: boolean;
  /** The saved agent client's id; null when none is saved, undefined when not read. */
  agentClientId: string | null | undefined;
}

export type Done = Readonly<Record<StepId, boolean>>;

/** The vault works: the full status when the page has it, else the public one. */
export function vaultOk(input: Pick<ProgressInput, "publicStatus" | "status">): boolean {
  if (input.status !== null) return input.status.vault.status === "ok";
  return input.publicStatus?.vaultReady === true;
}

export function doneSteps(input: ProgressInput): Done {
  const { publicStatus, status } = input;
  const saved = input.ready || status?.status === "complete" || publicStatus?.status === "complete";
  return {
    code: input.codeAccepted || saved || publicStatus?.adminClaimed === true,
    vault: vaultOk(input),
    buildbase: saved,
    admin: input.admin,
    webhook: input.webhookSaved || status?.webhookSecret === true,
    agents: input.agentClientId !== undefined && input.agentClientId !== null,
  };
}

/** Where to resume: the first required step not done, then the optional one unless skipped. */
export function resumeAt(done: Done, agentsSkipped: boolean): Place {
  const next = STEPS.find((step) => !done[step] && !OPTIONAL.has(step));
  if (next !== undefined) return next;
  return done.agents || agentsSkipped ? "done" : "agents";
}

/** A step opens once every step before it is done (an optional one may be passed). */
export function canOpen(step: Place, done: Done): boolean {
  const index = step === "done" ? STEPS.length : STEPS.indexOf(step);
  return STEPS.slice(0, index).every((before) => done[before] || OPTIONAL.has(before));
}

export function stepAfter(step: StepId): Place {
  return STEPS[STEPS.indexOf(step) + 1] ?? "done";
}

export function stepBefore(step: StepId): StepId | null {
  return STEPS[STEPS.indexOf(step) - 1] ?? null;
}

/** The API's host, which names its Worker in the Cloudflare dashboard (its route or domain). */
export function apiHost(apiBaseUrl: string): string | null {
  return URL.canParse(apiBaseUrl) ? new URL(apiBaseUrl).host : null;
}

const AGENTS_SKIPPED = "ce-setup-agents-skipped";

/** Whether this browser passed the optional AI agents step (a convenience, not progress). */
export const agentsSkip = {
  read(): boolean {
    try {
      return window.localStorage.getItem(AGENTS_SKIPPED) === "1";
    } catch {
      return false;
    }
  },
  save(): void {
    try {
      window.localStorage.setItem(AGENTS_SKIPPED, "1");
    } catch {
      // Storage refused: the wizard asks again next time, which is harmless.
    }
  },
};
