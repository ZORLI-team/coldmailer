/**
 * Where the API keeps each Microsoft 365 mailbox's Graph subscription: in
 * KV (`CACHE`), one record per mailbox (`graph_mbx:<mailbox id>`, its due
 * time also in the key's metadata so the keeper lists what is due without
 * reading every record) and an index from the subscription id to its
 * mailbox (`graph_sub:<subscription id>`). The clientState is kept only as
 * its SHA-256. A lost record only means the keeper makes a new
 * subscription; the old one ends by itself (CR-085).
 */
import { idSchema, type Id } from "@ce/core/ids";
import { z } from "zod";

const MAILBOX_PREFIX = "graph_mbx:";
const SUBSCRIPTION_PREFIX = "graph_sub:";

/** What the keeper does next for a mailbox's subscription. */
export const KEEPER_ACTIONS = Object.freeze(["renew", "reauthorize", "recreate"] as const);
export type KeeperAction = (typeof KEEPER_ACTIONS)[number];

const recordSchema = z.strictObject({
  workspaceId: idSchema("ws"),
  mailboxId: idSchema("mbx"),
  /** Null until the first subscription is made. */
  subscriptionId: z.string().min(1).nullable(),
  clientStateHash: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  expiresAt: z.number().int().nonnegative(),
  /** When the keeper acts next, in milliseconds. */
  dueAt: z.number().int().nonnegative(),
  action: z.enum(KEEPER_ACTIONS),
});
export type SubscriptionRecord = z.infer<typeof recordSchema>;

const indexSchema = z.strictObject({ workspaceId: idSchema("ws"), mailboxId: idSchema("mbx") });
const metadataSchema = z.object({ dueAt: z.number() });

function parseJson<T>(schema: z.ZodType<T>, text: string | null): T | null {
  if (text === null) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function recordOf(
  kv: KVNamespace,
  mailboxId: Id<"mbx">,
): Promise<SubscriptionRecord | null> {
  return parseJson(recordSchema, await kv.get(`${MAILBOX_PREFIX}${mailboxId}`));
}

/** The record of the mailbox a subscription belongs to, when it is still that mailbox's. */
export async function recordBySubscription(
  kv: KVNamespace,
  subscriptionId: string,
): Promise<SubscriptionRecord | null> {
  const index = parseJson(indexSchema, await kv.get(`${SUBSCRIPTION_PREFIX}${subscriptionId}`));
  if (index === null) return null;
  const record = await recordOf(kv, index.mailboxId);
  return record?.subscriptionId === subscriptionId ? record : null;
}

export async function saveRecord(kv: KVNamespace, record: SubscriptionRecord): Promise<void> {
  await kv.put(`${MAILBOX_PREFIX}${record.mailboxId}`, JSON.stringify(record), {
    metadata: { dueAt: record.dueAt },
  });
  if (record.subscriptionId !== null)
    await kv.put(
      `${SUBSCRIPTION_PREFIX}${record.subscriptionId}`,
      JSON.stringify({ workspaceId: record.workspaceId, mailboxId: record.mailboxId }),
    );
}

export async function forgetSubscription(kv: KVNamespace, subscriptionId: string): Promise<void> {
  await kv.delete(`${SUBSCRIPTION_PREFIX}${subscriptionId}`);
}

export async function dropRecord(kv: KVNamespace, record: SubscriptionRecord): Promise<void> {
  if (record.subscriptionId !== null) await forgetSubscription(kv, record.subscriptionId);
  await kv.delete(`${MAILBOX_PREFIX}${record.mailboxId}`);
}

/** Mailbox ids whose record is due by `now`, at most `limit`. */
export async function dueMailboxes(
  kv: KVNamespace,
  now: number,
  limit: number,
): Promise<Id<"mbx">[]> {
  const due: Id<"mbx">[] = [];
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix: MAILBOX_PREFIX, ...(cursor ? { cursor } : {}) });
    for (const key of page.keys) {
      const metadata = metadataSchema.safeParse(key.metadata);
      const id = idSchema("mbx").safeParse(key.name.slice(MAILBOX_PREFIX.length));
      if (id.success && (!metadata.success || metadata.data.dueAt <= now)) due.push(id.data);
      if (due.length >= limit) return due;
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor !== undefined);
  return due;
}
