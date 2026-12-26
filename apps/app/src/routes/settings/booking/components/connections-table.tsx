/** The connected Cal.com and Calendly accounts: whether each has been heard from, and Remove. */
import {
  Button,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
} from "@ce/ui";
import { useAges } from "../../../../lib/ages.ts";
import type { BookingConnection } from "../queries.ts";
import { bkw } from "./messages.ts";

export interface ConnectionsTableProps {
  connections: readonly BookingConnection[];
  onRemove: (connection: BookingConnection) => void;
}

function State({ connection }: { connection: BookingConnection }) {
  const { moment } = useAges();
  // Calendly made the subscription itself; Cal.com works once its webhook is added there.
  const heard = connection.lastReceivedAt;
  return (
    <TableStack
      primary={
        heard === null && connection.provider === "calcom" ? (
          <StatusChip tone="waiting">{bkw("booking.waiting")}</StatusChip>
        ) : (
          <StatusChip tone="positive">{bkw("booking.working")}</StatusChip>
        )
      }
      secondary={
        heard === null
          ? bkw("booking.waitingNote")
          : bkw("booking.lastHeard", { when: moment(heard) })
      }
    />
  );
}

export function ConnectionsTable({ connections, onRemove }: ConnectionsTableProps) {
  return (
    <Table>
      <TableCaption>{bkw("booking.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{bkw("booking.column.connection")}</TableHead>
          <TableHead>{bkw("booking.column.state")}</TableHead>
          <TableHead aria-label={bkw("booking.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {connections.map((connection) => (
          <TableRow key={connection.id}>
            <TableCell>
              <TableStack
                primary={connection.label}
                secondary={bkw(`booking.provider.${connection.provider}`)}
              />
            </TableCell>
            <TableCell>
              <State connection={connection} />
            </TableCell>
            <TableCell>
              <Button
                variant="quiet"
                size="sm"
                aria-label={bkw("booking.removeName", { name: connection.label })}
                onClick={() => {
                  onRemove(connection);
                }}
              >
                {bkw("booking.remove")}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
