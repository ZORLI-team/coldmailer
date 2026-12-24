/** Which setup step a screen belongs to, and the one after it (CR-151). */
import type { HomeStep, StepId } from "./steps.ts";

const SCREENS: readonly (readonly [prefix: string, id: StepId])[] = [
  ["/settings/connect-agent", "agent"],
  ["/mailboxes/domains", "domain"],
  ["/mailboxes", "mailbox"],
  ["/offers", "offer"],
  ["/personas", "persona"],
  ["/sequences", "sequence"],
  ["/companies", "companies"],
  ["/campaigns", "campaign"],
];

/** The step `pathname` is for, or null. A persona's screens are also where it is calibrated. */
export function stepOfScreen(pathname: string, steps: readonly HomeStep[]): HomeStep | null {
  const id = SCREENS.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )?.[1];
  const of = (wanted: StepId) => steps.find((step) => step.id === wanted) ?? null;
  if (id === undefined) return null;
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
