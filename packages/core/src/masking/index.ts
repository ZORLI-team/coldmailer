/**
 * `@ce/core/masking`: hides email addresses and secrets before anything is
 * logged or returned as error details (AC-F003-4, CL-CODE-06).
 */

export const REDACTED = "[redacted]";
const CIRCULAR = "[circular]";

const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;

/** Text shapes that are secrets wherever they appear. */
const SECRET_TEXT: readonly RegExp[] = [
  /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  /\b(sk|pk|rk)[-_](live[-_]|test[-_])?[A-Za-z0-9_-]{16,}/g,
  /\bya29\.[A-Za-z0-9._-]+/g,
  /\bxox[abprs]-[A-Za-z0-9-]+/g,
  /\b[A-Za-z0-9]{24,}:[A-Za-z0-9_-]{16,}\b/g,
];

/** Field names whose text values are secrets. Numbers and booleans under them are kept (token counts). */
const SECRET_KEY =
  /pass(word|phrase)|secret|token|authorization|cookie|credential|session|signature|^key$|(api|access|private|signing|master|data)[-_]?key/i;

/** `jane.doe@acme.com` becomes `j***@acme.com`. */
export function maskEmail(address: string): string {
  return address.replace(EMAIL, "$1***@$2");
}

/** Masks every email address and every secret-shaped run of text. */
export function maskText(text: string): string {
  let masked = text;
  for (const pattern of SECRET_TEXT)
    masked = masked.replace(pattern, (match, scheme: unknown) =>
      typeof scheme === "string" && /^(bearer|basic)$/i.test(scheme)
        ? `${scheme} ${REDACTED}`
        : REDACTED,
    );
  return maskEmail(masked);
}

export function isSecretKey(name: string): boolean {
  return SECRET_KEY.test(name);
}

function maskError(error: Error, seen: WeakSet<object>): Record<string, unknown> {
  const fields: Record<string, unknown> = { name: error.name, message: maskText(error.message) };
  for (const [key, value] of Object.entries(error)) fields[key] = maskEntry(key, value, seen);
  if (error.stack !== undefined) fields["stack"] = maskText(error.stack);
  if (error.cause !== undefined) fields["cause"] = maskAny(error.cause, seen);
  return fields;
}

function maskEntry(key: string, value: unknown, seen: WeakSet<object>): unknown {
  if (isSecretKey(key) && value !== null && value !== undefined) {
    if (typeof value !== "number" && typeof value !== "boolean") return REDACTED;
  }
  return maskAny(value, seen);
}

function maskAny(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return maskText(value);
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function" || typeof value === "symbol") return undefined;
  if (typeof value !== "object" || value === null) return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (seen.has(value)) return CIRCULAR;
  seen.add(value);
  try {
    if (value instanceof Error) return maskError(value, seen);
    if (Array.isArray(value)) return value.map((item: unknown) => maskAny(item, seen));
    const fields: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) fields[key] = maskEntry(key, item, seen);
    return fields;
  } finally {
    seen.delete(value);
  }
}

/**
 * A copy of `value`, safe to log: secret fields redacted, email addresses and
 * secret-shaped text masked, errors flattened, cycles cut.
 */
export function maskValue(value: unknown): unknown {
  return maskAny(value, new WeakSet());
}

/** Masks a named field: redacted whole when the name says it holds a secret. */
export function maskField(name: string, value: unknown): unknown {
  return maskEntry(name, value, new WeakSet());
}
