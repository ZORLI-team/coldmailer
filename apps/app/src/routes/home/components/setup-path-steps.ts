/** Which setup step a screen belongs to, and the one after it (CR-151). */
import { APP_ROUTES } from "@ce/core/app-routes";
import type { HomeStep, StepId } from "./steps.ts";

const SCREENS: readonly (readonly [prefix: string, id: StepId])[] = [
  [APP_ROUTES.connectAgent, "agent"],
  [APP_ROUTES.domains, "domain"],
  [APP_ROUTES.mailboxes, "mailbox"],
  [APP_ROUTES.offers, "offer"],
  [APP_ROUTES.personas, "persona"],
  [APP_ROUTES.sequences, "sequence"],
  [APP_ROUTES.companies, "companies"],
  [APP_ROUTES.campaigns, "campaign"],
];

/** The step `pathname` is for, or null. An agent is connected and put on a schedule on one screen; a persona's screens are also where it is calibrated. */
export function stepOfScreen(pathname: string, steps: readonly HomeStep[]): HomeStep | null {
  const id = SCREENS.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )?.[1];
  const of = (wanted: StepId) => steps.find((step) => step.id === wanted) ?? null;
  if (id === undefined) return null;
  if (id === "agent") return of(of("agent")?.status === "done" ? "schedule" : "agent");
  if (id !== "persona") return of(id);
  const ready = of("persona")?.status === "done" && of("companies")?.status === "done";
  return of(ready ? "calibrate" : "persona");
}

/** The next step a person can do now: after `current` first, then any left before it. */
export function stepAfter(current: HomeStep, steps: readonly HomeStep[]): HomeStep | null {
  const at = steps.indexOf(current);
  const others = [...steps.slice(at + 1), ...steps.slice(0, at)];
  return (
    others.find((step) => step.status === "todo") ??
    others.find((step) => step.status !== "done") ??
    null
  );
}
