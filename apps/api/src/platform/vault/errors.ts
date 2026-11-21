/**
 * Error codes of the vault (F-008). A missing, malformed or wrong MASTER_KEY
 * stops every secret-dependent feature with a clear 503 (AC-F008-4); none of
 * these messages ever holds a key or a secret.
 */
import { defineErrorCode } from "@ce/core/errors";

export const VAULT_ERRORS = Object.freeze({
  masterKeyMissing: defineErrorCode("vault.master_key_missing", {
    kind: "permanent",
    status: 503,
    description:
      "MASTER_KEY is not set, so features that need secrets are off. Set it as a Worker secret.",
  }),
  masterKeyInvalid: defineErrorCode("vault.master_key_invalid", {
    kind: "permanent",
    status: 503,
    description:
      "MASTER_KEY is not a base64-encoded 32-byte key, so features that need secrets are off. Generate one with `openssl rand -base64 32`.",
  }),
  masterKeyWrong: defineErrorCode("vault.master_key_wrong", {
    kind: "permanent",
    status: 503,
    description:
      "MASTER_KEY does not open the vault's data keys, so features that need secrets are off. Restore the MASTER_KEY the vault was created with.",
  }),
  secretUnreadable: defineErrorCode("vault.secret_unreadable", {
    kind: "permanent",
    status: 500,
    description: "A stored secret could not be decrypted. Replace it.",
  }),
});
