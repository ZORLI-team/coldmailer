/** Events as rows: what happened, about what, and its chain (CR-145), live or from a file (CR-231). */
import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
} from "@ce/ui";
import type { ReactNode } from "react";
import { useAges } from "../../../../lib/ages.ts";
import type { EventRecord } from "../queries.ts";
import eventNames from "./event-names.json";
import { evw } from "./messages.ts";

/** Every event the app records, in plain words; the test keeps it whole. */
export const EVENT_NAMES: Readonly<Record<string, string>> = eventNames;

export function EventRows({
  caption,
  items,
  end,
  onChain,
}: {
  caption: string;
  /** The next page's button, under the last row. */
  end: ReactNode;
  items: readonly EventRecord[];
  /** Shows the event's chain. */
  onChain: (event: EventRecord) => void;
}) {
  const { moment } = useAges();
  return (
    <Table end={end}>
      <TableCaption>{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{evw("events.list.event")}</TableHead>
          <TableHead>{evw("events.list.about")}</TableHead>
          <TableHead>{evw("events.list.chain")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((event) => (
          <TableRow key={event.id}>
            <TableCell>
              <TableStack
                primary={EVENT_NAMES[event.type] ?? event.type}
                secondary={evw("events.list.recorded", {
                  type: event.type,
                  at: moment(event.recordedAt),
                })}
              />
            </TableCell>
            <TableCell>{event.subject ?? evw("events.list.none")}</TableCell>
            <TableCell>
              <Button
                variant="quiet"
                size="sm"
                aria-label={evw("events.list.showChain", {
                  chain: event.correlationId,
                  event: event.type,
                })}
                onClick={() => {
                  onChain(event);
                }}
              >
                {event.correlationId}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
