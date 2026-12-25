/**
 * A company's timeline entries and its cursor (CR-131): the kinds of entry
 * `timeline.ts` lists, and the opaque cursor that pages them, newest first
 * and, at the same time, by key. CR-133 adds what the account history
 * keeps: removals, and each attribute value with the one before it.
 */
import { AppError } from "@ce/core/errors";
import { type SchedulingProviderId } from "@ce/core/kinds";
import type { CommitmentKind, RelationshipKind } from "@ce/db";
import { ACCOUNT_ERRORS } from "./errors.ts";

export interface Base {
  /** Unique within the company's timeline; with `at`, what the cursor keeps. */
  readonly key: string;
  readonly at: number;
  readonly threadId: string | null;
  /** Who: a user or agent id, `system`, or an address for messages. */
  readonly by: string | null;
}

export type TimelineEntry =
  | (Base & {
      readonly type: "message";
      readonly messageId: string;
      readonly direction: "inbound" | "outbound";
      readonly from: string;
      readonly to: string[];
      readonly subject: string;
      readonly snippet: string | null;
    })
  | (Base & {
      readonly type:
        "commitment_made" | "commitment_kept" | "commitment_dismissed" | "commitment_removed";
      readonly kind: CommitmentKind;
      readonly text: string;
      /** To whom: the person's name or address. */
      readonly to: string | null;
    })
  | (Base & {
      readonly type: "note_added" | "note_edited" | "note_removed";
      readonly noteId: string;
      readonly version: number;
      readonly text: string;
    })
  | (Base & {
      readonly type: "relationship_added" | "relationship_removed";
      readonly kind: RelationshipKind;
      readonly person: string;
      readonly related: string;
    })
  | (Base & {
      readonly type: "introduction_added" | "introduction_removed";
      readonly name: string;
      readonly introducedBy: string;
    })
  | (Base & {
      readonly type: "meeting_booked" | "meeting_cancelled";
      /** Who booked it: their name or address. */
      readonly person: string;
      readonly startsAt: number | null;
      /** The scheduling tool it was booked in. */
      readonly provider: SchedulingProviderId;
    })
  | (Base & {
      readonly type: "attribute_set";
      readonly attribute: { readonly key: string; readonly title: string };
      /** What it is set on: the company's name, or the person's. */
      readonly on: string;
      readonly value: string;
      /** The value it replaced; null when it was not set, or is not known (set before CR-133). */
      readonly previous: string | null;
    })
  | (Base & {
      readonly type: "attribute_cleared";
      readonly attribute: { readonly key: string; readonly title: string };
      readonly on: string;
      /** The value it held. */
      readonly previous: string;
    });

export interface TimelinePage {
  readonly items: readonly TimelineEntry[];
  readonly next: string | null;
}

export type Cursor = { readonly at: number; readonly key: string };

/** The cursor of `entry`, opaque to callers. */
export function cursorOf(entry: Cursor): string {
  return btoa(JSON.stringify([entry.at, entry.key]))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** The cursor a caller sent back, or 400 `account.timeline_cursor_invalid`. */
export function parseCursor(cursor: string): Cursor {
  try {
    const decoded: unknown = JSON.parse(atob(cursor.replace(/-/g, "+").replace(/_/g, "/")));
    if (Array.isArray(decoded) && typeof decoded[0] === "number" && typeof decoded[1] === "string")
      return { at: decoded[0], key: decoded[1] };
  } catch {
    // Falls through to the error below.
  }
  throw new AppError(ACCOUNT_ERRORS.timelineCursorInvalid);
}

/** Newest first; the same time by key, highest first. */
export function newestFirst(a: Cursor, b: Cursor): number {
  return b.at - a.at || (a.key < b.key ? 1 : a.key > b.key ? -1 : 0);
}
