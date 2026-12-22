/**
 * The re-check of a prospect's address before each step (AC-F039-3,
 * AC-F039-4; CR-074): an enrolment of a found contact sends only while
 * contact finding's `enrollableAddress` still allows its address (an
 * address checked longer ago than REVERIFY_EMAIL_AFTER_DAYS is checked
 * again first). Enrolments by address alone (no contact) are not asked.
 * Contact finding is loaded on first use: it reads the sequences' company
 * rules, so a static import would be a cycle.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";

export type AddressVerdict =
  { readonly allowed: true } | { readonly allowed: false; readonly reason: string };

/** Answers whether the address may still be enrolled in the workspace. */
export type AddressGate = (workspaceId: Id<"ws">, address: string) => Promise<AddressVerdict>;

/** The gate on the Worker's bindings, for the Workflow's checks. */
export async function workerAddressGate(
  runtime: EventRuntime,
  logger: Logger,
): Promise<AddressGate> {
  const { contactSettingsOf, contactsResolver, enrollableAddress } =
    await import("../contacts/index.ts");
  const resolver = await contactsResolver(runtime, logger);
  return async (workspaceId, address) => {
    const settings = contactSettingsOf(runtime, logger, workspaceId);
    const verdict = await enrollableAddress(
      { runtime, logger, settings, resolver },
      workspaceId,
      address,
    );
    return verdict.allowed ? { allowed: true } : { allowed: false, reason: verdict.reason };
  };
}
