/**
 * Reading a table for the workspace export (AC-F052-1): a page of
 * EXPORT_READ_ROWS at a time, from wherever the zip before stopped, until
 * this zip has all it may hold (CR-234). The events that left the database
 * are read from their files first (CR-231).
 */
import {
  EXPORT_FILE_BYTES,
  EXPORT_FILE_ROWS,
  EXPORT_PART_BYTES,
  EXPORT_READ_ROWS,
  EXPORT_ROW_IDS,
} from "@ce/core/constants";
import {
  outboxEvents,
  rowOrder,
  writtenAfter,
  writtenAt,
  type DataExportProgress,
  type ScopedRepository,
  type ScopedTable,
} from "@ce/db";
import { archivedEvents, archivesAfter } from "../../events/archive.ts";

/** What one zip holds at most; at least one page always goes in, so every zip gets further. */
export interface ExportLimits {
  /** The size of each part of the upload to R2. */
  readonly partBytes: number;
  readonly rows: number;
  /** Counted before the rows are compressed. */
  readonly bytes: number;
}

export const EXPORT_LIMITS: ExportLimits = Object.freeze({
  partBytes: EXPORT_PART_BYTES,
  rows: EXPORT_FILE_ROWS,
  bytes: EXPORT_FILE_BYTES,
});

/** Counts what went into a zip, and says when it is full. */
export class Allowance {
  readonly #limits: ExportLimits;
  #rows = 0;
  #bytes = 0;

  constructor(limits: ExportLimits) {
    this.#limits = limits;
  }

  get rows(): number {
    return this.#rows;
  }

  get full(): boolean {
    return this.#rows >= this.#limits.rows || this.#bytes >= this.#limits.bytes;
  }

  take(rows: number, bytes: number): void {
    this.#rows += rows;
    this.#bytes += bytes;
  }
}

/** The place in a table after the last row read. */
export type Place = NonNullable<DataExportProgress["within"]>;

export const FROM_THE_START: Place = Object.freeze({ archive: null, row: 0 });

export interface Page {
  readonly rows: readonly object[];
  /** Where reading goes on after these rows. */
  readonly next: Place;
}

/** Older events, a file at a time. */
async function* archivedPages(
  repository: ScopedRepository,
  bucket: R2Bucket,
  from: Place,
  stop: () => boolean,
): AsyncGenerator<Page | null> {
  for (const file of await archivesAfter(repository, from.archive)) {
    if (stop()) {
      yield null;
      return;
    }
    yield { rows: await archivedEvents(bucket, file), next: { ...from, archive: file.id } };
  }
}

/**
 * A table's rows after `from`. Which rows there are is looked up
 * EXPORT_ROW_IDS at a time, so no page reads its way past the pages before
 * it, however long the table is. When `stop` says so and more rows wait, the
 * last page is null.
 */
export async function* tablePages(
  repository: ScopedRepository,
  bucket: R2Bucket,
  table: ScopedTable,
  from: Place,
  stop: () => boolean,
): AsyncGenerator<Page | null> {
  let place = from;
  if (table === outboxEvents)
    for await (const page of archivedPages(repository, bucket, from, stop)) {
      yield page;
      if (page === null) return;
      place = page.next;
    }
  for (;;) {
    const found = await repository.aggregate(
      table,
      { row: rowOrder },
      {
        where: writtenAfter(place.row),
        orderBy: [rowOrder],
        limit: EXPORT_ROW_IDS,
        groupBy: [],
      },
    );
    const written = found.map(({ row }) => row);
    for (let at = 0; at < written.length; at += EXPORT_READ_ROWS) {
      if (stop()) {
        yield null;
        return;
      }
      const page = written.slice(at, at + EXPORT_READ_ROWS);
      place = { ...place, row: page.at(-1) ?? place.row };
      yield {
        rows: await repository.select(table, { where: writtenAt(page), orderBy: [rowOrder] }),
        next: place,
      };
    }
    if (written.length < EXPORT_ROW_IDS) return;
  }
}
