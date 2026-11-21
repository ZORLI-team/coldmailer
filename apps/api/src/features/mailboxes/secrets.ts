/**
 * A mailbox's secrets in the vault of its workspace: OAuth tokens (saved
 * with the coordinator's `saveMailboxTokens`) or an SMTP and IMAP password.
 * Reconnecting replaces them, never adds; removing wipes every one.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { mailboxTokenNames, saveMailboxTokens } from "../../objects/mailbox-coordinator/tokens.ts";
import type { AccountVault, ChangeContext } from "../../platform/vault/index.ts";
import { passwordNameOf } from "./model.ts";

export type MailboxSecrets =
  | { readonly kind: "oauth"; readonly accessToken: string; readonly refreshToken: string }
  | { readonly kind: "password"; readonly password: string };

function isNotFound(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.notFound.code;
}

/** Deletes the entry; one that is not there is already gone. */
async function forget(vault: AccountVault, name: string, change: ChangeContext): Promise<void> {
  try {
    await vault.delete(name, change);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

/** Every secret the mailbox may hold. */
function namesOf(mailboxId: Id<"mbx">): string[] {
  const tokens = mailboxTokenNames(mailboxId);
  return [tokens.accessToken, tokens.refreshToken, passwordNameOf(mailboxId)];
}

/** Wipes the mailbox's secrets, all of them or all but those of `keep`. */
export async function wipeSecrets(
  vault: AccountVault,
  mailboxId: Id<"mbx">,
  change: ChangeContext,
  keep: MailboxSecrets["kind"] | null = null,
): Promise<void> {
  const tokens = mailboxTokenNames(mailboxId);
  const kept =
    keep === "oauth"
      ? [tokens.accessToken, tokens.refreshToken]
      : keep === "password"
        ? [passwordNameOf(mailboxId)]
        : [];
  for (const name of namesOf(mailboxId))
    if (!kept.includes(name)) await forget(vault, name, change);
}

/** Saves the secrets in place of any the mailbox held before. */
export async function saveSecrets(
  vault: AccountVault,
  mailboxId: Id<"mbx">,
  secrets: MailboxSecrets,
  change: ChangeContext,
): Promise<void> {
  if (secrets.kind === "oauth") {
    await saveMailboxTokens(vault, mailboxId, secrets, change);
  } else {
    const name = passwordNameOf(mailboxId);
    try {
      await vault.replace(name, secrets.password, change);
    } catch (error) {
      if (!isNotFound(error)) throw error;
      await vault.put(name, secrets.password, change);
    }
  }
  await wipeSecrets(vault, mailboxId, change, secrets.kind);
}
