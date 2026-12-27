/**
 * Ticking everything a list's filters match, not only the rows read so far
 * (CR-247): it reads the pages that are missing, up to BULK_ROWS_MAX rows,
 * so the person sees what they are about to change, then ticks them all.
 */
import { BULK_ROWS_MAX } from "@ce/core/constants";
import { DataTableBulkAction } from "@ce/ui";
import { useState } from "react";
import type { Selection } from "../../lib/selection.ts";
import { formatCount } from "../../lib/format.ts";
import { t } from "../../messages/index.ts";

interface Read<Row> {
  readonly data: { readonly pages: readonly { readonly items: readonly Row[] }[] } | undefined;
  readonly hasNextPage: boolean;
  readonly isError: boolean;
}

/** A list `useNextPages` reads. */
export interface EveryPage<Row> {
  readonly items: readonly Row[];
  readonly hasNextPage: boolean;
  readonly fetchNextPage: () => Promise<Read<Row>>;
}

export function SelectEvery<Row>({
  pages,
  selection,
  busy,
}: {
  pages: EveryPage<Row>;
  selection: Selection<Row>;
  busy: boolean;
}) {
  const [reading, setReading] = useState(false);
  if (!pages.hasNextPage || pages.items.length >= BULK_ROWS_MAX) return null;
  const select = async () => {
    setReading(true);
    let rows = pages.items;
    let more = true;
    while (more && rows.length < BULK_ROWS_MAX) {
      const read = await pages.fetchNextPage();
      // The list says itself that a page did not come; what was read is ticked.
      if (read.isError || read.data === undefined) break;
      rows = read.data.pages.flatMap(({ items }) => items);
      more = read.hasNextPage;
    }
    selection.keep(rows.filter(selection.may));
    setReading(false);
  };
  return (
    <DataTableBulkAction disabled={busy || reading} onClick={() => void select()}>
      {reading
        ? t("bulk.reading", { count: formatCount(pages.items.length) })
        : t("bulk.selectEvery", { max: formatCount(BULK_ROWS_MAX) })}
    </DataTableBulkAction>
  );
}
