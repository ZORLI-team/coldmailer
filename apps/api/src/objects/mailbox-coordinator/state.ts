/**
 * What one mailbox's coordinator keeps in its Durable Object storage: which
 * mailbox and provider app it refreshes for, when the access token expires,
 * the mailbox's health and whether its sends are paused. The tokens
 * themselves stay in the vault (`tokens.ts`), never here.
 */
import { idSchema } from "@ce/core/ids";
import { z } from "zod";

export const MAILBOX_HEALTHS = Object.freeze([
  "healthy",
  "degraded",
  "reconnect_needed",
  "stopped",
] as const);
export type MailboxHealth = (typeof MAILBOX_HEALTHS)[number];

/** The providers a mailbox signs in to with OAuth. */
export const OAUTH_PROVIDERS = Object.freeze(["google"] as const);
/** What a coordinator's stored state may name: a Microsoft mailbox connected before CR-146 must still stop. */
export const STORED_OAUTH_PROVIDERS = Object.freeze([...OAUTH_PROVIDERS, "microsoft"] as const);

/** What the mailbox feature (T-023) tells the coordinator when a mailbox connects or reconnects. */
export const trackInputSchema = z.strictObject({
  mailboxId: idSchema("mbx"),
  workspaceId: idSchema("ws"),
  provider: z.enum(OAUTH_PROVIDERS),
  providerAppId: idSchema("app"),
  /** Whether the app is the workspace's own or the instance's (F-017). */
  providerAppScope: z.enum(["workspace", "instance"]),
  scopes: z.array(z.string().min(1)).readonly(),
  /** When the access token saved in the vault expires (ms since the epoch). */
  expiresAt: z.number().int(),
  correlationId: idSchema("cor"),
});
export type TrackInput = z.input<typeof trackInputSchema>;

export const coordinatorStateSchema = z.strictObject({
  mailboxId: idSchema("mbx"),
  workspaceId: idSchema("ws"),
  provider: z.enum(STORED_OAUTH_PROVIDERS),
  providerAppId: idSchema("app"),
  providerAppScope: z.enum(["workspace", "instance"]),
  scopes: z.array(z.string()).readonly(),
  expiresAt: z.number().int(),
  health: z.enum(MAILBOX_HEALTHS),
  sendsPaused: z.boolean(),
  /** Refreshes in a row that failed; 0 after a success. */
  failures: z.number().int().nonnegative(),
  lastRefreshedAt: z.number().int().nullable(),
});
export type CoordinatorState = z.infer<typeof coordinatorStateSchema>;

/** The key of the state in the object's storage. */
export const STATE_KEY = "state";

/** What callers see of a coordinator. */
export type CoordinatorStatus = Pick<
  CoordinatorState,
  | "mailboxId"
  | "workspaceId"
  | "providerAppId"
  | "expiresAt"
  | "health"
  | "sendsPaused"
  | "failures"
> & { readonly nextRefreshAt: number | null };

/** Why the coordinator no longer refreshes, or null while it does. */
export function endedBy(state: CoordinatorState): "reconnect_needed" | "stopped" | null {
  return state.health === "reconnect_needed" || state.health === "stopped" ? state.health : null;
}

/** Whether the stored state is still the one read before; a reconnect or a removal changes it. */
export function isSame(stored: CoordinatorState | null, read: CoordinatorState): boolean {
  return stored !== null && JSON.stringify(stored) === JSON.stringify(read);
}

export type AccessTokenAnswer =
  | { readonly ok: true; readonly accessToken: string; readonly expiresAt: number }
  | {
      readonly ok: false;
      readonly reason: "not_tracked" | "reconnect_needed" | "stopped" | "refresh_failed";
    };

export interface AccessTokenRequest {
  /** The provider just refused the current token (a 401): refresh now. */
  readonly rejected?: boolean;
  readonly correlationId?: string;
}
