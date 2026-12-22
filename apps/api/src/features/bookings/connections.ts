/**
 * Connecting and removing a scheduling tool (CR-158). Every connection has
 * its own delivery address and signing secret, kept in the workspace's
 * vault. For Cal.com the person pastes both into Cal.com, so the secret is
 * answered once. For Calendly they paste a personal access token: the
 * subscription is made with it, and it is kept (encrypted) only to end that
 * subscription when the connection is removed. Each change is audited.
 */
import {
  calendlyAccount,
  subscribeCalendly,
  unsubscribeCalendly,
  type CalendlyAccount,
  type SchedulingProviderId,
} from "@ce/adapters/scheduling";
import { BOOKING_CONNECTIONS_MAX, BOOKING_LABEL_MAX_CHARACTERS } from "@ce/core/constants";
import { AppError, CORE_ERRORS, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { asc, auditLog, bookingConnections, eq, type Database, type Row } from "@ce/db";
import type { BookingContext, Change } from "./context.ts";
import { BOOKING_ERRORS } from "./errors.ts";

export type ConnectionRow = Row<typeof bookingConnections>;

export const BOOKING_WEBHOOK_PREFIX = "/v1/webhooks/bookings";

const SECRET_BYTES = 32;

/** The vault names of a connection's secrets (vault names are lower case). */
export const signingSecretName = (id: string): string => `bookings.${id.toLowerCase()}.signing`;
const tokenName = (id: string): string => `bookings.${id.toLowerCase()}.token`;

/** Where the scheduling tool posts this connection's bookings. */
export function deliveryUrl(apiBase: string, workspaceId: Id<"ws">, id: string): string {
  return `${apiBase}${BOOKING_WEBHOOK_PREFIX}/${workspaceId}/${id}`;
}

function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(SECRET_BYTES));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function listConnections(
  db: Database,
  workspaceId: Id<"ws">,
): Promise<ConnectionRow[]> {
  return await db.forWorkspace(workspaceId).select(bookingConnections, {
    orderBy: [asc(bookingConnections.createdAt), asc(bookingConnections.id)],
  });
}

export async function findConnection(
  db: Database,
  workspaceId: Id<"ws">,
  id: string,
): Promise<ConnectionRow | null> {
  const [row] = await db
    .forWorkspace(workspaceId)
    .select(bookingConnections, { where: eq(bookingConnections.id, id), limit: 1 });
  return row ?? null;
}

interface NewConnection {
  readonly id: Id<"bkc">;
  readonly provider: SchedulingProviderId;
  readonly label: string;
  readonly account: CalendlyAccount | null;
  readonly subscriptionUri: string | null;
}

async function save(
  context: BookingContext,
  change: Change,
  added: NewConnection,
): Promise<ConnectionRow> {
  const { db } = context.runtime;
  const repository = db.forWorkspace(change.workspaceId);
  const { id, provider, label } = added;
  const [inserted] = await db.batch([
    repository.insert(bookingConnections, {
      id,
      provider,
      label,
      accountUri: added.account?.uri ?? null,
      subscriptionUri: added.subscriptionUri,
      lastReceivedAt: null,
      createdBy: change.actor,
    }),
    repository.insert(auditLog, {
      actor: change.actor,
      action: "booking_connection.added",
      subject: `booking_connection:${id}`,
      before: null,
      after: { provider, label },
      correlationId: change.correlationId,
    }),
  ]);
  const [row] = inserted;
  if (row === undefined) throw new AppError(BOOKING_ERRORS.notFound, { details: { id } });
  return row;
}

/** Deletes the connection's secrets; one that stays behind is logged, not thrown. */
async function forgetSecrets(context: BookingContext, id: string, change: Change): Promise<void> {
  const vault = context.vault.forWorkspace(change.workspaceId);
  for (const name of [signingSecretName(id), tokenName(id)])
    await vault.delete(name, change).catch((error: unknown) => {
      const { code } = toAppError(error);
      // Cal.com has no token, and a connection that failed may have saved neither.
      if (code !== CORE_ERRORS.notFound.code)
        context.logger.warn("booking secret was not deleted", { code });
    });
}

async function roomFor(context: BookingContext, change: Change): Promise<ConnectionRow[]> {
  const rows = await listConnections(context.runtime.db, change.workspaceId);
  if (rows.length >= BOOKING_CONNECTIONS_MAX)
    throw new AppError(BOOKING_ERRORS.limitReached, { details: { max: BOOKING_CONNECTIONS_MAX } });
  return rows;
}

/** A Cal.com connection and its secret, which is never shown again. */
export async function connectCalcom(
  context: BookingContext,
  input: { label: string },
  change: Change,
): Promise<{ connection: ConnectionRow; secret: string }> {
  await roomFor(context, change);
  const id = context.runtime.newId("bkc");
  const secret = newSecret();
  await context.vault.forWorkspace(change.workspaceId).put(signingSecretName(id), secret, change);
  try {
    const connection = await save(context, change, {
      id,
      provider: "calcom",
      label: input.label.trim(),
      account: null,
      subscriptionUri: null,
    });
    return { connection, secret };
  } catch (error) {
    await forgetSecrets(context, id, change);
    throw error;
  }
}

/** Ends the Calendly subscription; when Calendly refuses, its deliveries only meet a 404. */
async function endSubscription(context: BookingContext, token: string, uri: string) {
  await unsubscribeCalendly(context.fetch, token, uri).catch((error: unknown) => {
    context.logger.warn("calendly subscription was not ended", { code: toAppError(error).code });
  });
}

/** Subscribes to the bookings of the Calendly account the token belongs to. */
export async function connectCalendly(
  context: BookingContext,
  input: { token: string; apiBase: string },
  change: Change,
): Promise<ConnectionRow> {
  const existing = await roomFor(context, change);
  const token = input.token.trim();
  const account = await calendlyAccount(context.fetch, token);
  if (existing.some((row) => row.accountUri === account.uri))
    throw new AppError(BOOKING_ERRORS.alreadyConnected);
  const id = context.runtime.newId("bkc");
  const signingKey = newSecret();
  const vault = context.vault.forWorkspace(change.workspaceId);
  let subscriptionUri: string | null = null;
  try {
    // Saved first, so the first delivery can be checked however soon it comes.
    await vault.put(signingSecretName(id), signingKey, change);
    await vault.put(tokenName(id), token, change);
    subscriptionUri = await subscribeCalendly(context.fetch, token, {
      account,
      callbackUrl: deliveryUrl(input.apiBase, change.workspaceId, id),
      signingKey,
    });
    return await save(context, change, {
      id,
      provider: "calendly",
      label: account.name.trim().slice(0, BOOKING_LABEL_MAX_CHARACTERS) || "Calendly",
      account,
      subscriptionUri,
    });
  } catch (error) {
    if (subscriptionUri !== null) await endSubscription(context, token, subscriptionUri);
    await forgetSecrets(context, id, change);
    throw error;
  }
}

/** Removes the connection and its secrets; the meetings it recorded stay. */
export async function removeConnection(
  context: BookingContext,
  id: string,
  change: Change,
): Promise<void> {
  const { db } = context.runtime;
  const row = await findConnection(db, change.workspaceId, id);
  if (row === null) throw new AppError(BOOKING_ERRORS.notFound, { details: { id } });
  if (row.subscriptionUri !== null) {
    // Without its token the subscription stays at Calendly, whose deliveries then meet a 404.
    const token = await context.vault
      .forWorkspace(change.workspaceId)
      .get(tokenName(id))
      .catch(() => null);
    if (token !== null) await endSubscription(context, token.reveal(), row.subscriptionUri);
  }
  const repository = db.forWorkspace(change.workspaceId);
  await db.batch([
    repository.delete(bookingConnections, eq(bookingConnections.id, id)),
    repository.insert(auditLog, {
      actor: change.actor,
      action: "booking_connection.removed",
      subject: `booking_connection:${id}`,
      before: { provider: row.provider, label: row.label },
      after: null,
      correlationId: change.correlationId,
    }),
  ]);
  await forgetSecrets(context, id, change);
}
