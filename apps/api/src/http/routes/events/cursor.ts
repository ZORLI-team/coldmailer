/**
 * Keyset paging for the event explorer: newest first by creation time, then
 * by key. The cursor is opaque to clients (base64url of the last row's time
 * and key); a cursor that does not read back is invalid input.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";

const cursorSchema = z.tuple([z.number().int().nonnegative(), z.string().min(1)]);

export interface CursorPosition {
  createdAt: number;
  key: string;
}

export function encodeCursor(position: CursorPosition): string {
  const json = JSON.stringify([position.createdAt, position.key]);
  return btoa(json).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeCursor(cursor: string): CursorPosition {
  try {
    const json = atob(cursor.replaceAll("-", "+").replaceAll("_", "/"));
    const [createdAt, key] = cursorSchema.parse(JSON.parse(json));
    return { createdAt, key };
  } catch (error) {
    throw new AppError(CORE_ERRORS.invalidInput, {
      message: "The cursor is not one this API gave out.",
      details: { field: "cursor" },
      cause: error,
    });
  }
}

/**
 * One page from rows read with `limit + 1`: the first `limit` rows, and a
 * cursor after the last of them when there are more.
 */
export function pageOf<Row>(
  rows: readonly Row[],
  limit: number,
  positionOf: (row: Row) => CursorPosition,
): { items: Row[]; nextCursor: string | null } {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const more = rows.length > limit && last !== undefined;
  return { items, nextCursor: more ? encodeCursor(positionOf(last)) : null };
}
