/**
 * The `before` the event explorer's lists took before `cursor` (CR-209):
 * base64url of the last row's time and key, opaque to clients. One that does
 * not read back is invalid input.
 */
import { fromBase64Url, toBase64Url } from "@ce/core/base64";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";

const cursorSchema = z.tuple([z.number().int().nonnegative(), z.string().min(1)]);

export interface CursorPosition {
  createdAt: number;
  key: string;
}

export function encodeCursor(position: CursorPosition): string {
  const json = JSON.stringify([position.createdAt, position.key]);
  return toBase64Url(new TextEncoder().encode(json));
}

export function decodeCursor(cursor: string): CursorPosition {
  try {
    const bytes = fromBase64Url(cursor);
    const json: unknown = JSON.parse(new TextDecoder().decode(bytes ?? undefined));
    const [createdAt, key] = cursorSchema.parse(json);
    return { createdAt, key };
  } catch (error) {
    throw new AppError(CORE_ERRORS.invalidInput, {
      message: "The cursor is not one this API gave out.",
      details: { field: "before" },
      cause: error,
    });
  }
}
