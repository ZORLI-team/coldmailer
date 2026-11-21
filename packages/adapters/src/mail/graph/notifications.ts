/**
 * What Graph POSTs to the webhooks (AC-F044-2, AC-F044-3): the validation
 * request when a subscription is created (`?validationToken=…`, answered
 * with the token as plain text), change notifications, and lifecycle
 * notifications. Every notification carries the subscription's clientState:
 * a random secret made when subscribing, kept only as its SHA-256 and
 * compared in constant time, so a notification is trusted only when it
 * names a subscription of ours and brings its secret back.
 */
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import { textBytes, toBase64Url } from "./base64.ts";

export const GRAPH_LIFECYCLE_EVENTS = Object.freeze([
  "reauthorizationRequired",
  "subscriptionRemoved",
  "missed",
] as const);
export type GraphLifecycleEvent = (typeof GRAPH_LIFECYCLE_EVENTS)[number];

/** Graph allows a clientState of up to 128 characters; 32 random bytes fit. */
const CLIENT_STATE_BYTES = 32;

const notificationSchema = z.object({
  subscriptionId: z.string().min(1),
  clientState: z.string().nullable().optional(),
  changeType: z.string().optional(),
  lifecycleEvent: z.string().optional(),
});
const notificationsSchema = z.object({ value: z.array(notificationSchema).min(1) });

export type GraphNotification =
  | {
      readonly kind: "change";
      readonly subscriptionId: string;
      readonly clientState: string | null;
    }
  | {
      readonly kind: "lifecycle";
      readonly subscriptionId: string;
      readonly clientState: string | null;
      readonly event: GraphLifecycleEvent;
    };

const isLifecycleEvent = (value: string): value is GraphLifecycleEvent =>
  (GRAPH_LIFECYCLE_EVENTS as readonly string[]).includes(value);

/**
 * The notifications of a webhook body. Lifecycle events this adapter does
 * not know are left out; a body that is not Graph's shape is refused
 * (`validation.invalid_input`).
 */
export function parseGraphNotifications(body: unknown): GraphNotification[] {
  const { value } = parseWith(notificationsSchema, body, { source: "graph notifications" });
  return value.flatMap((entry): GraphNotification[] => {
    const base = { subscriptionId: entry.subscriptionId, clientState: entry.clientState ?? null };
    if (entry.lifecycleEvent === undefined) return [{ kind: "change", ...base }];
    return isLifecycleEvent(entry.lifecycleEvent)
      ? [{ kind: "lifecycle", ...base, event: entry.lifecycleEvent }]
      : [];
  });
}

/** The validation token of a subscription validation request, or null when it is not one. */
export function graphValidationToken(url: string): string | null {
  const token = new URL(url).searchParams.get("validationToken");
  return token === null || token === "" ? null : token;
}

/** A fresh secret clientState for a new subscription. */
export function newClientState(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(CLIENT_STATE_BYTES)));
}

/** The SHA-256 of a clientState, as hex: what the server keeps. */
export async function hashClientState(clientState: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", textBytes(clientState)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** True when `given` hashes to `expectedHash`; the comparison takes the same time either way. */
export async function clientStateMatches(
  expectedHash: string,
  given: string | null,
): Promise<boolean> {
  if (given === null) return false;
  const actual = await hashClientState(given);
  if (actual.length !== expectedHash.length) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index += 1)
    difference |= actual.charCodeAt(index) ^ expectedHash.charCodeAt(index);
  return difference === 0;
}

export interface LifecycleRecovery {
  /** Read the mailbox's changes now (from the stored position). */
  readonly readNow: boolean;
  /** What to do with the subscription. */
  readonly subscription: "reauthorize" | "recreate" | "keep";
}

/**
 * The recovery for each lifecycle event (AC-F044-2, docs/REFERENCE.md):
 * `reauthorizationRequired` reauthorizes and renews the subscription;
 * `subscriptionRemoved` makes a new one and reads what may have been
 * missed meanwhile; `missed` (Graph dropped notifications) reads now.
 */
export function lifecycleRecovery(event: GraphLifecycleEvent): LifecycleRecovery {
  switch (event) {
    case "reauthorizationRequired":
      return { readNow: false, subscription: "reauthorize" };
    case "subscriptionRemoved":
      return { readNow: true, subscription: "recreate" };
    case "missed":
      return { readNow: true, subscription: "keep" };
  }
}
