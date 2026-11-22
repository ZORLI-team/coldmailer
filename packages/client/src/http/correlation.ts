/**
 * Correlation ids for requests (AC-F016-3): a `cor_` prefixed ULID, the form
 * `@ce/core/ids` makes and the API accepts in X-Correlation-Id. The client
 * may import only types from @ce/core, so it makes its own: 10 characters of
 * millisecond time and 16 random ones, in Crockford base32.
 */
import type { Id } from "@ce/core/ids";

export const CORRELATION_HEADER = "X-Correlation-Id";
export const WORKSPACE_HEADER = "X-Workspace-Id";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BASE = CROCKFORD.length;
const TIME_CHARS = 10;
const RANDOM_CHARS = 16;

export type CorrelationId = Id<"cor">;

export interface CorrelationSource {
  /** Milliseconds since the epoch. */
  readonly now?: () => number;
  /** Fills the array with random bytes. */
  readonly random?: (bytes: Uint8Array) => void;
}

function encodeTime(time: number): string {
  let text = "";
  let rest = Math.max(0, Math.floor(time));
  for (let index = 0; index < TIME_CHARS; index += 1) {
    text = (CROCKFORD[rest % BASE] ?? "0") + text;
    rest = Math.floor(rest / BASE);
  }
  return text;
}

/** A correlation id factory; the default uses the clock and Web Crypto. */
export function createCorrelationIds(source: CorrelationSource = {}): () => CorrelationId {
  const now = source.now ?? Date.now;
  const random =
    source.random ??
    ((bytes: Uint8Array) => {
      globalThis.crypto.getRandomValues(bytes);
    });
  return () => {
    const bytes = new Uint8Array(RANDOM_CHARS);
    random(bytes);
    const tail = Array.from(bytes, (byte) => CROCKFORD[byte % BASE] ?? "0").join("");
    return `cor_${encodeTime(now())}${tail}`;
  };
}

export const newCorrelationId = createCorrelationIds();
