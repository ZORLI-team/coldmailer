/**
 * Per-account data keys (AC-F008-1): one random AES-256 key per workspace (and
 * one for the instance), stored only wrapped by MASTER_KEY. A key that does
 * not unwrap means MASTER_KEY changed: `vault.master_key_wrong` (AC-F008-4).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { dataKeys, desc, eq, isNull, type Database, type ScopedRepository } from "@ce/db";
import { importAesKey, KEY_BYTES, open, randomBytes, seal } from "./crypto.ts";
import { VAULT_ERRORS } from "./errors.ts";

/** The first data key of an account. Rotation adds the next version. */
const FIRST_VERSION = 1;

export interface DataKey {
  version: number;
  key: CryptoKey;
}

/** `instance` or the workspace id: the account a key or secret belongs to. */
export function accountOf(scope: ScopedRepository): string {
  return scope.workspaceId ?? "instance";
}

function wrapContext(scope: ScopedRepository, version: number): string {
  // An identifier, not the brand: it must not follow a rebrand (stored keys derive from it).
  return `coldmailer:data_key:${accountOf(scope)}:${version}`;
}

export class DataKeyring {
  readonly #db: Database;
  readonly #masterKey: () => Promise<CryptoKey>;
  readonly #opened = new Map<string, Promise<DataKey>>();

  constructor(db: Database, masterKey: () => Promise<CryptoKey>) {
    this.#db = db;
    this.#masterKey = masterKey;
  }

  /** The account's current key, or null when it has none yet. */
  async current(scope: ScopedRepository): Promise<DataKey | null> {
    const [row] = await scope.select(dataKeys, {
      where: isNull(dataKeys.retiredAt),
      orderBy: [desc(dataKeys.version)],
      limit: 1,
    });
    return row === undefined ? null : this.#open(scope, row);
  }

  /** The account's current key, created on first use. */
  async currentOrCreate(scope: ScopedRepository): Promise<DataKey> {
    const existing = await this.current(scope);
    if (existing !== null) return existing;
    const raw = randomBytes(KEY_BYTES);
    const wrapped = await seal(await this.#masterKey(), raw, wrapContext(scope, FIRST_VERSION));
    try {
      await this.#db.batch([
        scope.insert(dataKeys, {
          version: FIRST_VERSION,
          wrappedKey: wrapped.ciphertext,
          iv: wrapped.iv,
        }),
      ]);
    } catch (error) {
      // Another request created the account's key first: use that one.
      if (!(error instanceof AppError && error.code === CORE_ERRORS.conflict.code)) throw error;
      const raced = await this.current(scope);
      if (raced === null) throw error;
      return raced;
    }
    return { version: FIRST_VERSION, key: await importAesKey(raw) };
  }

  /** The account's key of `version`, which an entry was encrypted with. */
  async version(scope: ScopedRepository, version: number): Promise<DataKey> {
    const [row] = await scope.select(dataKeys, { where: eq(dataKeys.version, version), limit: 1 });
    if (row === undefined)
      throw new AppError(VAULT_ERRORS.secretUnreadable, { details: { dataKeyVersion: version } });
    return this.#open(scope, row);
  }

  #open(
    scope: ScopedRepository,
    row: { version: number; wrappedKey: string; iv: string },
  ): Promise<DataKey> {
    const cacheKey = `${accountOf(scope)}:${row.version}`;
    let opened = this.#opened.get(cacheKey);
    if (opened === undefined) {
      opened = this.#unwrap(scope, row);
      this.#opened.set(cacheKey, opened);
      // A failed unwrap is not cached, so a corrected MASTER_KEY is picked up on the next use.
      void opened.catch(() => this.#opened.delete(cacheKey));
    }
    return opened;
  }

  async #unwrap(
    scope: ScopedRepository,
    row: { version: number; wrappedKey: string; iv: string },
  ): Promise<DataKey> {
    const raw = await open(
      await this.#masterKey(),
      { ciphertext: row.wrappedKey, iv: row.iv },
      wrapContext(scope, row.version),
    );
    if (raw === null || raw.length !== KEY_BYTES)
      throw new AppError(VAULT_ERRORS.masterKeyWrong, {
        details: { account: accountOf(scope), dataKeyVersion: row.version },
      });
    return { version: row.version, key: await importAesKey(raw) };
  }
}
