/**
 * What can be done with the rows a person ticked (CR-237): how many, each
 * action, and every row shown at one press. The bar stands at the bottom of
 * the list, so ticking a row never moves the rows. An action goes through the
 * same request as the row's own button, a few at a time; what could not be
 * changed stays ticked, with why.
 */
import {
  Button,
  DataTableBulkAction,
  DataTableBulkActions,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Notice,
} from "@ce/ui";
import { useState } from "react";
import type { Selection } from "../../lib/selection.ts";
import { t } from "../../messages/index.ts";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import type { ProblemArea } from "../problem/problems.ts";
import { SelectEvery, type EveryPage } from "./select-every.tsx";
import { useBulk, type BulkRun } from "./use-bulk.ts";

interface BulkChange<Row> extends BulkRun<Row> {
  readonly label: string;
  /** Asked first, for what stops or removes something; told how many it is about. */
  readonly confirm?: (count: number) => {
    readonly title: string;
    readonly text: string;
    /** The button that does it; the change's own label without it. */
    readonly action?: string;
  };
}

export interface BulkAction<Row> extends Pick<BulkChange<Row>, "label"> {
  /** The rows it can change; without it, every row. The others are left as they are. */
  readonly fits?: (row: Row) => boolean;
  /** What it does, or the ways to do it, picked from a menu, such as a reason. */
  readonly changes: readonly BulkChange<Row>[];
}

/** An action with one way to do it. */
export const bulkAction = <Row,>({
  fits,
  ...change
}: BulkChange<Row> & Pick<BulkAction<Row>, "fits">): BulkAction<Row> => ({
  label: change.label,
  ...(fits === undefined ? {} : { fits }),
  changes: [change],
});

export interface BulkBarProps<Row> {
  selection: Selection<Row>;
  nameOf: (row: Row) => string;
  area: ProblemArea;
  /** The operations to read again after a change. */
  refresh: readonly string[];
  /** Those that stop or remove something last. */
  actions: readonly BulkAction<Row>[];
  /** The list's pages, to tick what it has not read yet too. */
  pages?: EveryPage<Row>;
}

interface Asking<Row> {
  readonly change: BulkChange<Row>;
  readonly rows: readonly Row[];
}

function Action<Row>({
  action,
  picked,
  busy,
  onChange,
}: {
  action: BulkAction<Row>;
  picked: readonly Row[];
  busy: boolean;
  onChange: (asked: Asking<Row>) => void;
}) {
  const rows = action.fits === undefined ? picked : picked.filter(action.fits);
  if (rows.length === 0 && !busy) return null;
  // Says how many when it is not all of them.
  const label =
    rows.length === picked.length
      ? action.label
      : t("bulk.some", { action: action.label, count: rows.length });
  const [only, ...others] = action.changes;
  if (only === undefined) return null;
  if (others.length === 0)
    return (
      <DataTableBulkAction
        disabled={busy}
        onClick={() => {
          onChange({ change: only, rows });
        }}
      >
        {label}
      </DataTableBulkAction>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={busy}>
        <DataTableBulkAction>
          {label} <Icon name="openMenu" />
        </DataTableBulkAction>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {action.changes.map((change) => (
          <DropdownMenuItem
            key={change.label}
            onSelect={() => {
              onChange({ change, rows });
            }}
          >
            {change.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BulkBar<Row>({
  selection,
  nameOf,
  area,
  refresh,
  actions,
  pages,
}: BulkBarProps<Row>) {
  const { picked, rows, toggleAll } = selection;
  const [asking, setAsking] = useState<Asking<Row> | null>(null);
  const { start, progress, held, failure, forget } = useBulk({ selection, nameOf, area, refresh });
  const busy = progress !== null;
  if (picked.length === 0 && !busy && failure === null) return null;
  const question = asking?.change.confirm?.(asking.rows.length);
  return (
    <div className="ce-app-bulk">
      {failure === null ? null : (
        <Notice
          tone="caution"
          role="alert"
          title={t("bulk.failed", { count: failure.count })}
          actions={<Button onClick={forget}>{t("app.close")}</Button>}
        >
          {failure.text}
        </Notice>
      )}
      {picked.length === 0 && !busy ? null : (
        <DataTableBulkActions
          label={t("bulk.label")}
          count={
            busy
              ? t(held ? "bulk.held" : "bulk.working", progress)
              : t("bulk.count", { count: picked.length })
          }
        >
          {picked.length === rows.length ? null : (
            <DataTableBulkAction
              disabled={busy}
              onClick={() => {
                toggleAll(true);
              }}
            >
              {t("list.selectAll")}
            </DataTableBulkAction>
          )}
          {pages === undefined ? null : (
            <SelectEvery pages={pages} selection={selection} busy={busy} />
          )}
          <DataTableBulkAction
            disabled={busy}
            onClick={() => {
              toggleAll(false);
            }}
          >
            {t("bulk.clear")}
          </DataTableBulkAction>
          {actions.map((action) => (
            <Action
              key={action.label}
              action={action}
              picked={picked}
              busy={busy}
              onChange={(asked) => {
                if (asked.change.confirm === undefined) void start(asked.change, asked.rows);
                else setAsking(asked);
              }}
            />
          ))}
        </DataTableBulkActions>
      )}
      <ConfirmDialog
        open={question !== undefined}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        title={question?.title ?? ""}
        text={question?.text ?? ""}
        confirmLabel={question?.action ?? asking?.change.label ?? ""}
        caution
        onConfirm={() => {
          if (asking !== null) void start(asking.change, asking.rows);
          setAsking(null);
        }}
      />
    </div>
  );
}
