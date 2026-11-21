/**
 * The vault (F-008): envelope encryption of every secret with a per-account
 * data key wrapped by MASTER_KEY, masked reads, audited changes and a health
 * check for a missing or wrong MASTER_KEY.
 */
export { VAULT_ERRORS } from "./errors.ts";
export {
  assertVaultReady,
  checkVaultHealth,
  type VaultHealth,
  type VaultHealthOptions,
} from "./health.ts";
export type { VaultEnv } from "./master-key.ts";
export {
  changeContextSchema,
  secretMetadataSchema,
  secretNameSchema,
  SecretValue,
  type ChangeContext,
  type SecretMetadata,
} from "./secret.ts";
export {
  createVault,
  type AccountVault,
  type SecretAction,
  type Vault,
  type VaultOptions,
} from "./vault.ts";
