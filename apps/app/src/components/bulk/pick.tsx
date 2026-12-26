/** The checkboxes of a list whose rows can be changed together (CR-237). */
import { Checkbox, TableCell, TableHead } from "@ce/ui";
import type { ReactNode } from "react";
import type { Selection } from "../../lib/selection.ts";
import { t } from "../../messages/index.ts";

/** The first column's header: every row shown at once. */
export function PickAllHead<Row>({ selection }: { selection: Selection<Row> }) {
  const { rows, picked, toggleAll } = selection;
  const all = rows.length > 0 && picked.length === rows.length;
  return (
    <TableHead className="ce-table__check">
      <Checkbox
        aria-label={t("list.selectAll")}
        checked={all || (picked.length > 0 ? "indeterminate" : false)}
        disabled={rows.length === 0}
        onCheckedChange={(on) => {
          toggleAll(on === true);
        }}
      />
    </TableHead>
  );
}

interface PickProps<Row> {
  selection: Selection<Row>;
  row: Row;
  name: string;
}

/** A row's checkbox. */
export function Pick<Row>({ selection, row, name }: PickProps<Row>) {
  return (
    <Checkbox
      aria-label={t("list.select", { name })}
      checked={selection.has(row)}
      onCheckedChange={(on) => {
        selection.toggle(row, on === true);
      }}
    />
  );
}

/** A table row's first cell; empty for a row nothing can be done with. */
export function PickCell<Row>(props: PickProps<Row>) {
  return (
    <TableCell className="ce-table__check">
      {props.selection.may(props.row) ? <Pick {...props} /> : null}
    </TableCell>
  );
}

/** A ListRow with its checkbox beside it, as the row itself is a link. */
export function PickRow<Row>({ children, ...props }: PickProps<Row> & { children: ReactNode }) {
  return (
    <div className="ce-app-pick" data-picked={props.selection.has(props.row) ? "" : undefined}>
      {props.selection.may(props.row) ? <Pick {...props} /> : null}
      {children}
    </div>
  );
}
