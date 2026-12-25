/**
 * A provider's `Retry-After` header as whole seconds (RFC 9110 §10.2.3): a
 * number of seconds or an HTTP date. Undefined when it is missing or
 * unreadable. The event runtime waits at least this long before it retries.
 */
import { MS_PER_SECOND } from "@ce/core/time";

export function retryAfterSeconds(headers: Headers, now: number = Date.now()): number | undefined {
  const value = headers.get("retry-after")?.trim();
  if (value === undefined || value === "") return undefined;
  if (/^\d+$/.test(value)) return Number(value);
  const at = Date.parse(value);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, Math.ceil((at - now) / MS_PER_SECOND));
}
