/**
 * What the vault hands out (AC-F008-2). Reads return metadata with a masked
 * form showing at most the last 4 characters; the one runtime read returns a
 * `SecretValue`, which serialises to the masked form, never to the secret.
 */
import { z } from "zod";
import { SECRET_SHOWN_TAIL_CHARACTERS } from "@ce/core/constants";

const MASK = "••••";

/** A stable dotted name, for example `google.client_secret` or `buildbase.api_token`. */
export const secretNameSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/, "lowercase dotted name");

export const secretValueSchema = z.string().min(1);

/** Who changes a secret, for the audit log (AC-F008-3). */
export const changeContextSchema = z.object({
  /** A user id, an agent id or `system`. */
  actor: z.string().min(1),
  correlationId: z.string().min(1),
});
export type ChangeContext = z.infer<typeof changeContextSchema>;

/** Everything an API may show about a secret: no value, no ciphertext. */
export const secretMetadataSchema = z.strictObject({
  name: z.string(),
  masked: z.string(),
  last4: z.string(),
  dataKeyVersion: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  updatedBy: z.string().nullable(),
  lastUsedAt: z.number().int().nullable(),
});
export type SecretMetadata = z.infer<typeof secretMetadataSchema>;

/**
 * The tail kept in clear. A secret shorter than three tails shows none, so a
 * short value is never mostly revealed.
 */
export function tailOf(value: string): string {
  const characters = Array.from(value);
  if (characters.length < SECRET_SHOWN_TAIL_CHARACTERS * 3) return "";
  return characters.slice(characters.length - SECRET_SHOWN_TAIL_CHARACTERS).join("");
}

export function maskedForm(last4: string): string {
  return `${MASK}${last4}`;
}

/** A decrypted secret for runtime use. Only `reveal()` gives the value. */
export class SecretValue {
  readonly name: string;
  readonly masked: string;
  readonly #value: string;

  constructor(name: string, value: string) {
    this.name = name;
    this.#value = value;
    this.masked = maskedForm(tailOf(value));
  }

  /** The secret itself, for the one call that needs it. Never log or return it. */
  reveal(): string {
    return this.#value;
  }

  toJSON(): string {
    return this.masked;
  }

  toString(): string {
    return this.masked;
  }
}
