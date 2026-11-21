/**
 * Monotonic ULIDs (https://github.com/ulid/spec): 10 characters of
 * millisecond time and 16 of randomness in Crockford base32, so ids sort by
 * creation time. Ids made in the same millisecond, or while the clock runs
 * backwards, increment the previous randomness and stay in order.
 */
import { AppError } from "../errors/app-error.ts";
import { CORE_ERRORS } from "../errors/core-codes.ts";

export const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BASE = CROCKFORD.length;
const TIME_CHARS = 10;
const RANDOM_CHARS = 16;
const LATEST_TIME = 2 ** 48 - 1;

export const ULID_PATTERN = "[0-7][0-9A-HJKMNP-TV-Z]{25}";

/** Fills the array with random bytes. */
export type RandomSource = (bytes: Uint8Array) => void;

export interface UlidOptions {
  /** Milliseconds since the epoch. */
  now?: () => number;
  random?: RandomSource;
}

interface WebCrypto {
  getRandomValues(bytes: Uint8Array): Uint8Array;
}

const webCrypto = (): WebCrypto => (globalThis as unknown as { crypto: WebCrypto }).crypto;
const systemRandom: RandomSource = (bytes) => {
  webCrypto().getRandomValues(bytes);
};

function encodeTime(time: number): string {
  if (!Number.isInteger(time) || time < 0 || time > LATEST_TIME)
    throw new AppError(CORE_ERRORS.unexpected, { message: "The clock gave an invalid time." });
  let text = "";
  let rest = time;
  for (let index = 0; index < TIME_CHARS; index += 1) {
    text = CROCKFORD.charAt(rest % BASE) + text;
    rest = Math.floor(rest / BASE);
  }
  return text;
}

/** Adds one to base32 digits in place; false when every digit was already the highest. */
function increment(digits: number[]): boolean {
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    const digit = digits[index] ?? 0;
    if (digit < BASE - 1) {
      digits[index] = digit + 1;
      return true;
    }
    digits[index] = 0;
  }
  return false;
}

export function createUlidFactory(options: UlidOptions = {}): () => string {
  const now = options.now ?? (() => Date.now());
  const random = options.random ?? systemRandom;
  let lastTime = -1;
  let lastDigits: number[] = [];

  return () => {
    const time = now();
    if (time <= lastTime) {
      if (!increment(lastDigits)) throw new AppError(CORE_ERRORS.idClockExhausted);
    } else {
      const bytes = new Uint8Array(RANDOM_CHARS);
      random(bytes);
      // 256 is a multiple of 32, so the low five bits of a random byte are uniform.
      lastDigits = Array.from(bytes, (byte) => byte % BASE);
      lastTime = time;
    }
    return encodeTime(lastTime) + lastDigits.map((digit) => CROCKFORD.charAt(digit)).join("");
  };
}

/** The creation time, in milliseconds, written in a ULID's first ten characters. */
export function ulidTime(ulid: string): number {
  let time = 0;
  for (const char of ulid.slice(0, TIME_CHARS)) time = time * BASE + CROCKFORD.indexOf(char);
  return time;
}
