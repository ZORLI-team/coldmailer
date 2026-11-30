import type { ColumnDef } from "../../components/data-table/features.ts";
import { useState } from "react";
import {
  DataTableBulkAction,
  DataTableBulkActions,
} from "../../components/data-table/bulk-actions.tsx";
import { DataTableColumnHeader } from "../../components/data-table/column-header.tsx";
import { DataTable } from "../../components/data-table/data-table.tsx";
import { DataTableToolbar } from "../../components/data-table/toolbar.tsx";
import { DataTableViewOptions } from "../../components/data-table/view-options.tsx";
import { FilterPill } from "../../components/filter-pill.tsx";
import { List, ListRow } from "../../components/list-row.tsx";
import { StatusChip } from "../../components/status-chip.tsx";
import { Meter, TableStack } from "../../components/table.tsx";
import { GallerySection, type SectionProps } from "./section.tsx";

interface Mailbox {
  id: string;
  address: string;
  provider: string;
  sent: number;
  outOf: number;
  healthy: boolean;
}

const mailboxes: Mailbox[] = [
  {
    id: "sam",
    address: "sam@trybrightside.co",
    provider: "Google",
    sent: 18,
    outOf: 30,
    healthy: true,
  },
  {
    id: "alex",
    address: "alex@trybrightside.co",
    provider: "Microsoft",
    sent: 0,
    outOf: 30,
    healthy: false,
  },
  {
    id: "jo",
    address: "jo@trybrightside.co",
    provider: "SMTP",
    sent: 12,
    outOf: 20,
    healthy: true,
  },
];

const columns: ColumnDef<Mailbox>[] = [
  {
    accessorKey: "address",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Mailbox" />,
    cell: ({ row }) => (
      <TableStack primary={row.original.address} secondary={row.original.provider} />
    ),
  },
  {
    accessorKey: "sent",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Sent today" />,
    cell: ({ row }) => (
      <>
        {row.original.sent} of {row.original.outOf}
        <Meter value={row.original.sent} max={row.original.outOf} label="Sent today" />
      </>
    ),
  },
  {
    id: "status",
    header: "Status",
    enableSorting: false,
    cell: ({ row }) =>
      row.original.healthy ? (
        <StatusChip tone="positive">Healthy</StatusChip>
      ) : (
        <StatusChip tone="caution">Reconnect needed</StatusChip>
      ),
  },
];

const columnNames: Record<string, string> = {
  address: "Mailbox",
  sent: "Sent today",
  status: "Status",
};

export function DataSection({ prefix }: SectionProps) {
  const [open, setOpen] = useState("copperleaf");
  return (
    <>
      <GallerySection title="DataTable">
        <DataTable
          columns={columns}
          data={mailboxes}
          getRowId={(row) => row.id}
          pageSize={2}
          selectable
          labels={{
            caption: `Mailboxes (${prefix})`,
            selectAll: "Select all mailboxes",
            selectRow: (id) => `Select ${id}`,
            pagination: {
              region: `Pages (${prefix})`,
              previous: "Previous",
              next: "Next",
              status: (first, last, total) => `${first} to ${last} of ${total}`,
            },
          }}
          toolbar={(table) => (
            <DataTableToolbar aria-label="Mailbox filters">
              <FilterPill pressed count={3}>
                All
              </FilterPill>
              <FilterPill pressed={false} count={1}>
                Needs you
              </FilterPill>
              <DataTableViewOptions
                table={table}
                label="Columns"
                columnLabel={(id) => columnNames[id] ?? id}
              />
            </DataTableToolbar>
          )}
          bulkActions={(rows) => (
            <DataTableBulkActions count={`${rows.length} selected`} label="Bulk actions">
              <DataTableBulkAction>Pause</DataTableBulkAction>
              <DataTableBulkAction>Remove</DataTableBulkAction>
            </DataTableBulkActions>
          )}
        />
        <DataTable
          columns={columns}
          data={[]}
          getRowId={(row) => row.id}
          pageSize={2}
          loading
          labels={{
            caption: `Mailboxes loading (${prefix})`,
            selectAll: "Select all mailboxes",
            selectRow: (id) => `Select ${id}`,
            pagination: {
              region: `Loading pages (${prefix})`,
              previous: "Previous",
              next: "Next",
              status: () => "Loading",
            },
          }}
        />
      </GallerySection>
      <GallerySection title="ListRow">
        <List>
          <ListRow
            title="Priya Raman, Copperleaf Digital"
            meta="2m"
            snippet="Does it work with QuickBooks Online?"
            chips={<StatusChip tone="positive">Interested</StatusChip>}
            current={open === "copperleaf"}
            unread
            onClick={() => {
              setOpen("copperleaf");
            }}
          />
          <ListRow
            title="Northwind Studio"
            sub="About 25 people, agency"
            score="84"
            current={open === "northwind"}
            onClick={() => {
              setOpen("northwind");
            }}
          />
        </List>
      </GallerySection>
    </>
  );
}
