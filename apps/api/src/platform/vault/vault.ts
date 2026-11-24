/**
 * The vault (F-008): `createVault({ db, env }).forWorkspace(id)` (or
 * `.forInstance()`) stores, reads, replaces and deletes an account's secrets.
 * Secrets are AES-256-GCM encrypted under the account's data key (AC-F008-1);
 * reads return masked metadata (AC-F008-2); storing, replacing and deleting
 * write an audit entry in the same batch, while runtime use only updates
 * last_used_at (AC-F008-3).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { parseWith } from "@ce/core/validation";
import {
  asc,
  auditLog,
  eq,
  vaultEntries,
  type Database,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { decodeText, encodeText, open, seal } from "./crypto.ts";
import { accountOf, DataKeyring } from "./data-keys.ts";
import { VAULT_ERRORS } from "./errors.ts";
import { importMasterKey, type VaultEnv } from "./master-key.ts";
import {
  changeContextSchema,
  maskedForm,
  secretNameSchema,
  secretValueSchema,
  SecretValue,
  tailOf,
  type ChangeContext,
  type SecretMetadata,
} from "./secret.ts";

export interface VaultOptions {
  db: Database;
  env: VaultEnv;
  /** The clock for last_used_at; Date.now by default. Pass the database's clock. */
  now?: () => number;
}

export type SecretAction = "secret.stored" | "secret.replaced" | "secret.deleted";

export interface AccountVault {
  /** Stores a new secret; 409 `resource.conflict` when the name is taken. */
  put(name: string, value: string, change: ChangeContext): Promise<SecretMetadata>;
  /** Decrypts a secret for runtime use and records only last_used_at. */
  get(name: string): Promise<SecretValue>;
  /** Replaces a secret's value; 404 when there is none. */
  replace(name: string, value: string, change: ChangeContext): Promise<SecretMetadata>;
  /** Deletes a secret; 404 when there is none. Works without MASTER_KEY. */
  delete(name: string, change: ChangeContext): Promise<void>;
  /** Masked metadata of one secret; 404 when there is none. */
  describe(name: string): Promise<SecretMetadata>;
  /** Masked metadata of every secret of the account, by name. */
  list(): Promise<SecretMetadata[]>;
}

export interface Vault {
  forWorkspace(workspaceId: string): AccountVault;
  forInstance(): AccountVault;
}

type Entry = Row<typeof vaultEntries>;

function metadataOf(entry: Entry): SecretMetadata {
  return {
    name: entry.name,
    masked: maskedForm(entry.last4),
    last4: entry.last4,
    dataKeyVersion: entry.dataKeyVersion,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    updatedBy: entry.updatedBy ?? null,
    lastUsedAt: entry.lastUsedAt ?? null,
  };
}

/** What the audit log keeps of a secret: its name and masked form, never the value. */
function snapshot(entry: { name: string; last4: string; dataKeyVersion: number }) {
  return {
    name: entry.name,
    masked: maskedForm(entry.last4),
    dataKeyVersion: entry.dataKeyVersion,
  };
}

function entryContext(scope: ScopedRepository, name: string, version: number): string {
  // An identifier, not the brand: it must not follow a rebrand (stored keys derive from it).
  return `coldmailer:vault:${accountOf(scope)}:${name}:${version}`;
}

export function createVault(options: VaultOptions): Vault {
  const { db, env } = options;
  const now = options.now ?? Date.now;
  let masterKey: Promise<CryptoKey> | undefined;
  const keyring = new DataKeyring(db, () => (masterKey ??= importMasterKey(env.MASTER_KEY)));
  const account = (scope: ScopedRepository) => accountVault(db, keyring, scope, now);
  return Object.freeze({
    forWorkspace: (workspaceId: string) => account(db.forWorkspace(workspaceId)),
    forInstance: () => account(db.forInstance()),
  });
}

function accountVault(
  db: Database,
  keyring: DataKeyring,
  scope: ScopedRepository,
  now: () => number,
): AccountVault {
  const byName = (name: string) => eq(vaultEntries.name, name);

  async function find(name: string): Promise<Entry> {
    const [entry] = await scope.select(vaultEntries, { where: byName(name), limit: 1 });
    if (entry === undefined)
      throw new AppError(CORE_ERRORS.notFound, {
        message: "No secret has this name.",
        details: { name },
      });
    return entry;
  }

  async function encrypt(name: string, value: string) {
    const dataKey = await keyring.currentOrCreate(scope);
    const sealed = await seal(
      dataKey.key,
      encodeText(value),
      entryContext(scope, name, dataKey.version),
    );
    return { ...sealed, dataKeyVersion: dataKey.version, last4: tailOf(value) };
  }

  function audit(
    action: SecretAction,
    name: string,
    change: ChangeContext,
    before: object | null,
    after: object | null,
  ) {
    return scope.insert(auditLog, {
      actor: change.actor,
      action,
      subject: `secret:${name}`,
      before,
      after,
      correlationId: change.correlationId,
    });
  }

  function parseInput(name: string, value: string | null, change: ChangeContext) {
    const parsed = {
      name: parseWith(secretNameSchema, name, { source: "secret name" }),
      change: parseWith(changeContextSchema, change, { source: "secret change" }),
    };
    if (value !== null) parseWith(secretValueSchema, value, { source: "secret value" });
    return parsed;
  }

  return Object.freeze({
    async put(name, value, change) {
      const input = parseInput(name, value, change);
      const sealed = await encrypt(input.name, value);
      try {
        const [[entry]] = await db.batch([
          scope.insert(vaultEntries, {
            name: input.name,
            ...sealed,
            updatedBy: input.change.actor,
          }),
          audit(
            "secret.stored",
            input.name,
            input.change,
            null,
            snapshot({ name: input.name, ...sealed }),
          ),
        ]);
        if (entry === undefined) throw new AppError(CORE_ERRORS.unexpected);
        return metadataOf(entry);
      } catch (error) {
        if (error instanceof AppError && error.code === CORE_ERRORS.conflict.code)
          throw new AppError(CORE_ERRORS.conflict, {
            message: "A secret with this name exists. Replace it instead.",
            details: { name: input.name },
            cause: error,
          });
        throw error;
      }
    },

    async get(name) {
      const entry = await find(parseWith(secretNameSchema, name, { source: "secret name" }));
      const dataKey = await keyring.version(scope, entry.dataKeyVersion);
      const plain = await open(
        dataKey.key,
        entry,
        entryContext(scope, entry.name, entry.dataKeyVersion),
      );
      const value = plain === null ? null : decodeText(plain);
      if (value === null)
        throw new AppError(VAULT_ERRORS.secretUnreadable, { details: { name: entry.name } });
      await db.batch([scope.update(vaultEntries, { lastUsedAt: now() }, byName(entry.name))]);
      return new SecretValue(entry.name, value);
    },

    async replace(name, value, change) {
      const input = parseInput(name, value, change);
      const before = await find(input.name);
      const sealed = await encrypt(input.name, value);
      const [[entry]] = await db.batch([
        scope.update(
          vaultEntries,
          { ...sealed, updatedBy: input.change.actor },
          byName(input.name),
        ),
        audit(
          "secret.replaced",
          input.name,
          input.change,
          snapshot(before),
          snapshot({ name: input.name, ...sealed }),
        ),
      ]);
      if (entry === undefined)
        throw new AppError(CORE_ERRORS.conflict, { details: { name: input.name } });
      return metadataOf(entry);
    },

    async delete(name, change) {
      const input = parseInput(name, null, change);
      const before = await find(input.name);
      await db.batch([
        scope.delete(vaultEntries, byName(input.name)),
        audit("secret.deleted", input.name, input.change, snapshot(before), null),
      ]);
    },

    async describe(name) {
      return metadataOf(await find(parseWith(secretNameSchema, name, { source: "secret name" })));
    },

    async list() {
      const entries = await scope.select(vaultEntries, { orderBy: [asc(vaultEntries.name)] });
      return entries.map(metadataOf);
    },
  } satisfies AccountVault);
}
