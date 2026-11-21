/**
 * Works out the setup checklist (D-024) from what the page knows: the public
 * status anyone may read, and the full status once the setup code (or an
 * instance admin's sign-in) let the page in.
 */
import type { Schemas } from "@ce/client";
import { t } from "../../../messages/index.ts";
import type { SetupStatus } from "./access.ts";
import type { ChecklistItem, StepState } from "./setup-progress.tsx";

export interface ChecklistInput {
  publicStatus: Schemas.PublicSetupStatus | undefined;
  status: SetupStatus | null;
  accessDone: boolean;
  /** BuildBase is set up as far as the app can tell (its config is ready). */
  ready: boolean;
  webhookSaved: boolean;
}

function known(value: boolean | undefined): StepState {
  if (value === undefined) return "unknown";
  return value ? "done" : "todo";
}

/** The vault is ready when the full status says so, else when the public one does. */
export function vaultReady(input: ChecklistInput): boolean | undefined {
  if (input.status !== null) return input.status.vault.status === "ok";
  return input.publicStatus?.vaultReady;
}

function originsNote(status: SetupStatus | null): string | undefined {
  const origins = status?.appOrigins;
  if (origins === undefined || origins === null) return undefined;
  const list = origins.origins.join(", ");
  if (origins.source === "derived")
    return t("setup.checklist.originsDerived", { site: origins.site ?? "" });
  if (origins.source === "settings") return t("setup.checklist.originsSettings", { origins: list });
  return t("setup.checklist.originsVariable", { origins: list });
}

export function checklistItems(input: ChecklistInput): ChecklistItem[] {
  const { publicStatus, status } = input;
  const vault = vaultReady(input);
  const buildBaseDone =
    input.ready || status?.status === "complete" || publicStatus?.status === "complete";
  const origins = status === null ? undefined : status.appOrigins !== null;
  const note = originsNote(status);
  return [
    { title: "setup.step.access", state: input.accessDone ? "done" : "todo" },
    { title: "setup.step.vault", state: vault === false ? "problem" : known(vault) },
    { title: "setup.step.buildbase", state: buildBaseDone ? "done" : "todo" },
    { title: "setup.step.origins", state: known(origins), ...(note === undefined ? {} : { note }) },
    {
      title: "setup.step.admin",
      state: known(status?.adminClaimed ?? publicStatus?.adminClaimed),
    },
    {
      title: "setup.step.webhook",
      state: input.webhookSaved ? "done" : known(status?.webhookSecret),
    },
  ];
}
