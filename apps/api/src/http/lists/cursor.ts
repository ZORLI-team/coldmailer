/**
 * The cursor of a list (CR-208): where a page ended, as the order it was
 * read in and the last row's values in that order. It is opaque to callers.
 * It carries no permission: every read keeps its own workspace and access
 * filters, so a cursor someone changed only starts at another place.
 */
import { fromBase64Url, toBase64Url } from "@ce/core/base64";
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { LIST_ERRORS } from "./errors.ts";

/** The last row's value in each column of the order. */
export type Position = readonly (string | number)[];

const cursorSchema = z.tuple([z.string()], z.union([z.string(), z.number()]));

export function encodeCursor(sort: string, position: Position): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify([sort, ...position])));
}

function parsed(cursor: string): unknown {
  const bytes = fromBase64Url(cursor);
  if (bytes === null) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

/** The position in `cursor`, or 400 `list.cursor_invalid` when it is not of this order. */
export function decodeCursor(cursor: string, sort: string, columns: number): Position {
  const read = cursorSchema.safeParse(parsed(cursor));
  if (read.success) {
    const [readSort, ...position] = read.data;
    if (readSort === sort && position.length === columns) return position;
  }
  throw new AppError(LIST_ERRORS.cursorInvalid, { details: { field: "cursor" } });
}
