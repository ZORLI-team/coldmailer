/**
 * The rows of a list a person ticked, to change them together (CR-237). Only
 * rows in the list count: one that a filter or a change took away is not among
 * the picked, so nothing that is not listed is ever changed.
 */
import { useState } from "react";

export interface Selection<Row> {
  /** Every row that may be ticked. */
  readonly rows: readonly Row[];
  readonly picked: readonly Row[];
  readonly has: (row: Row) => boolean;
  readonly may: (row: Row) => boolean;
  readonly toggle: (row: Row, on: boolean) => void;
  readonly toggleAll: (on: boolean) => void;
  /** Keeps only these ticked: the ones a change did not reach. */
  readonly keep: (rows: readonly Row[]) => void;
}

export function useSelection<Row>(
  shown: readonly Row[],
  keyOf: (row: Row) => string,
  may: (row: Row) => boolean = () => true,
): Selection<Row> {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
  const rows = shown.filter(may);
  const has = (row: Row) => keys.has(keyOf(row));
  const keep = (kept: readonly Row[]) => {
    setKeys(new Set(kept.map(keyOf)));
  };
  return {
    rows,
    picked: rows.filter(has),
    has: (row) => may(row) && has(row),
    may,
    toggle: (row, on) => {
      setKeys((current) => {
        const next = new Set(current);
        if (on) next.add(keyOf(row));
        else next.delete(keyOf(row));
        return next;
      });
    },
    toggleAll: (on) => {
      keep(on ? rows : []);
    },
    keep,
  };
}
