/**
 * Templates and signatures (F-024): a workspace's message templates with
 * named slots, and plain-text signatures per mailbox, per member, or per
 * member on one mailbox. The send interface reads them; their screens and
 * routes come with the features that edit them.
 */
import { CORE_ERRORS, AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { signatureTextSchema, templateInputSchema, type TemplateInput } from "@ce/core/templates";
import { and, eq, signatures, templates, type Database, type Row, inJsonList } from "@ce/db";

export type TemplateRow = Row<typeof templates>;
export type SignatureRow = Row<typeof signatures>;

const ANY = "*";

/** `<mailbox or *>:<user or *>`: who a signature is for. */
export function ownerKeyOf(mailboxId: Id<"mbx"> | null, userId: string | null): string {
  return `${mailboxId ?? ANY}:${userId ?? ANY}`;
}

export async function findTemplate(
  db: Database,
  workspaceId: Id<"ws">,
  templateId: Id<"tpl">,
): Promise<TemplateRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(templates, {
    where: eq(templates.id, templateId),
    limit: 1,
  });
  return row ?? null;
}

/** Saves a new template, its slots checked; answers its row. */
export async function createTemplate(
  db: Database,
  workspaceId: Id<"ws">,
  input: TemplateInput,
  context: { id: Id<"tpl">; actor: string },
): Promise<TemplateRow> {
  const fields = parseWith(templateInputSchema, input, { source: "template" });
  const [[row]] = await db.batch([
    db
      .forWorkspace(workspaceId)
      .insert(templates, { ...fields, id: context.id, updatedBy: context.actor }),
  ]);
  if (row === undefined) throw new AppError(CORE_ERRORS.unexpected);
  return row;
}

/** Replaces a template's fields; 404 when it is not in the workspace. */
export async function updateTemplate(
  db: Database,
  workspaceId: Id<"ws">,
  templateId: Id<"tpl">,
  input: TemplateInput,
  actor: string,
): Promise<TemplateRow> {
  const fields = parseWith(templateInputSchema, input, { source: "template" });
  const [[row]] = await db.batch([
    db
      .forWorkspace(workspaceId)
      .update(templates, { ...fields, updatedBy: actor }, eq(templates.id, templateId)),
  ]);
  if (row === undefined) throw new AppError(CORE_ERRORS.notFound, { details: { templateId } });
  return row;
}

export interface SignatureOwner {
  /** The mailbox it signs for; null for every mailbox of the member. */
  readonly mailboxId: Id<"mbx"> | null;
  /** The member it signs for; null for everyone sending from the mailbox. */
  readonly userId: string | null;
}

/** Saves the signature for its owner, replacing one saved before. */
export async function setSignature(
  db: Database,
  workspaceId: Id<"ws">,
  owner: SignatureOwner,
  text: string,
  id: Id<"sig">,
): Promise<void> {
  if (owner.mailboxId === null && owner.userId === null)
    throw new AppError(CORE_ERRORS.invalidInput, { details: { reason: "no_owner" } });
  const value = parseWith(signatureTextSchema, text, { source: "signature" });
  const workspace = db.forWorkspace(workspaceId);
  const ownerKey = ownerKeyOf(owner.mailboxId, owner.userId);
  await db.batch([
    workspace.delete(signatures, eq(signatures.ownerKey, ownerKey)),
    workspace.insert(signatures, { ...owner, id, ownerKey, text: value }),
  ]);
}

/**
 * The signature for a message from `mailboxId` sent by `userId`: the
 * member's own on that mailbox, else the mailbox's, else the member's; null
 * when none is saved or it is blank.
 */
export async function signatureFor(
  db: Database,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
  userId: string | null,
): Promise<string | null> {
  const order =
    userId === null
      ? [ownerKeyOf(mailboxId, null)]
      : [ownerKeyOf(mailboxId, userId), ownerKeyOf(mailboxId, null), ownerKeyOf(null, userId)];
  const rows = await db.forWorkspace(workspaceId).select(signatures, {
    where: and(inJsonList(signatures.ownerKey, order)),
    limit: order.length,
  });
  for (const key of order) {
    const text = rows.find((row) => row.ownerKey === key)?.text.trim() ?? "";
    if (text !== "") return text;
  }
  return null;
}
