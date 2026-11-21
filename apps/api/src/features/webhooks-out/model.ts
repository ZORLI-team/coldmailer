/**
 * Endpoint addresses and the retry schedule (AC-F048-1). An endpoint is an
 * https address with a hostname (no IP address, no user name or password);
 * `http://localhost` and `http://127.0.0.1` are also taken, for a receiver
 * on the machine running `pnpm dev` (a deployed Worker cannot reach them).
 * A failed attempt is tried again after RETRY_DELAYS_SECONDS (the last
 * delay repeating) until WEBHOOK_OUT_MAX_HOURS after the delivery was made.
 */
import { RETRY_DELAYS_SECONDS, WEBHOOK_OUT_MAX_HOURS } from "@ce/core/constants";

const MS_PER_SECOND = 1000;
const MS_PER_HOUR = 3_600_000;
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

function parsed(input: string): URL | null {
  try {
    return new URL(input.trim());
  } catch {
    return null;
  }
}

/** The endpoint address as stored, or null when it may not be one. */
export function normalizeEndpointUrl(input: string): string | null {
  const url = parsed(input);
  if (url === null || url.username !== "" || url.password !== "") return null;
  const local = LOCAL_HOSTS.includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
  if (
    !local &&
    (IPV4.test(url.hostname) || url.hostname.startsWith("[") || !url.hostname.includes("."))
  )
    return null;
  url.hash = "";
  return url.toString();
}

/** When a new delivery stops being tried. */
export function giveUpAt(createdAt: number): number {
  return createdAt + WEBHOOK_OUT_MAX_HOURS * MS_PER_HOUR;
}

/** When to try again after `attempts` failed attempts; null when it is time to give up. */
export function nextAttemptAt(attempts: number, now: number, giveUp: number): number | null {
  const delays = RETRY_DELAYS_SECONDS;
  const delay = delays[Math.min(attempts, delays.length) - 1] ?? delays[delays.length - 1] ?? 0;
  const next = now + delay * MS_PER_SECOND;
  return next > giveUp ? null : next;
}

export const subjectOf = (endpointId: string): string => `webhook:${endpointId}`;

/** The vault name of an endpoint's signing secret (vault names are lower case). */
export const secretNameOf = (endpointId: string): string => `webhooks.${endpointId.toLowerCase()}`;
