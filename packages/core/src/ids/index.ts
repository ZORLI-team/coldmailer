/**
 * `@ce/core/ids`: prefixed ULIDs such as `ws_01JC7Z...` (AC-F003-3). The
 * prefixes are the list in docs/ARCHITECTURE.md (Data); add one there and here.
 */
import { z } from "zod";
import { AppError } from "../errors/app-error.ts";
import { CORE_ERRORS } from "../errors/core-codes.ts";
import { createUlidFactory, ULID_PATTERN, ulidTime, type UlidOptions } from "./ulid.ts";

export { ID_BODY_PATTERN, idPattern } from "../id-patterns/index.ts";
export { ULID_PATTERN, type RandomSource, type UlidOptions } from "./ulid.ts";

export const ID_PREFIXES = Object.freeze([
  "ws",
  "usr",
  "mbx",
  "dom",
  "thr",
  "msg",
  "drf",
  "cmp",
  "seq",
  "enr",
  "co",
  "ct",
  "prs",
  "ofr",
  "evt",
  "cor",
  "app",
  "key",
  "tpl",
  "sig",
  "whk",
  "dlv",
  "cmt",
  "acn",
  "rel",
  "atr",
  "cms",
  "bkc",
  "mtg",
  "sgn",
  "tsk",
  "tty",
  "wrk",
  "trl",
  "egr",
  "plt",
  "gol",
  "win",
] as const);

export type IdPrefix = (typeof ID_PREFIXES)[number];
export type Id<Prefix extends IdPrefix = IdPrefix> = `${Prefix}_${string}`;
export type IdFactory = <Prefix extends IdPrefix>(prefix: Prefix) => Id<Prefix>;

const ID = new RegExp(`^(${ID_PREFIXES.join("|")})_(${ULID_PATTERN})$`);

export function isIdPrefix(value: unknown): value is IdPrefix {
  return typeof value === "string" && (ID_PREFIXES as readonly string[]).includes(value);
}

/** An id factory with its own clock and randomness, for tests and replays. */
export function createIdFactory(options: UlidOptions = {}): IdFactory {
  const nextUlid = createUlidFactory(options);
  return <Prefix extends IdPrefix>(prefix: Prefix): Id<Prefix> => {
    if (!isIdPrefix(prefix))
      throw new AppError(CORE_ERRORS.unknownIdPrefix, { details: { prefix: String(prefix) } });
    return `${prefix}_${nextUlid()}`;
  };
}

/** A new sortable id with a registered prefix; throws `id.unknown_prefix` for any other. */
export const newId: IdFactory = createIdFactory();

export function isId<Prefix extends IdPrefix>(
  value: unknown,
  prefix?: Prefix,
): value is Id<Prefix> {
  if (typeof value !== "string") return false;
  const match = ID.exec(value);
  return match !== null && (prefix === undefined || match[1] === prefix);
}

/** Reads an id from outside input; throws `id.invalid` when it is not one of `prefix`. */
export function parseId<Prefix extends IdPrefix>(value: unknown, prefix: Prefix): Id<Prefix> {
  if (!isId(value, prefix)) throw new AppError(CORE_ERRORS.invalidId, { details: { prefix } });
  return value;
}

/** A zod schema for an id with the given prefix. */
export function idSchema<Prefix extends IdPrefix>(prefix: Prefix): z.ZodType<Id<Prefix>> {
  return z.custom<Id<Prefix>>((value) => isId(value, prefix), {
    error: `Expected a ${prefix}_ id`,
  });
}

/** When the id was made, in milliseconds since the epoch. */
export function idTime(id: Id): number {
  return ulidTime(id.slice(id.indexOf("_") + 1));
}
