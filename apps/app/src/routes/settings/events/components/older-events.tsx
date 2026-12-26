/**
 * Events that left the live log (CR-231): they are kept in files, newest
 * first, each said by the time it covers. Opening one shows its events, a
 * page at a time; choosing an event's chain keeps those of it in the file.
 */
import {
  Button,
  EmptyState,
  Loading,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ce/ui";
import { EVENT_LIVE_DAYS, EVENT_RETENTION_DAYS } from "@ce/core/constants";
import { useState } from "react";
import { NextPageButton } from "../../../../components/next-page-button.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { formatMoment } from "../../../../lib/format.ts";
import {
  useArchivedEvents,
  useEventArchives,
  type ArchiveSearch,
  type EventArchive,
} from "../queries.ts";
import { EventRows } from "./event-rows.tsx";
import { evw } from "./messages.ts";

const spanOf = ({ from, until }: EventArchive) => ({
  from: formatMoment(from),
  until: formatMoment(until),
});

function ArchivedEvents({ archive, onClose }: { archive: EventArchive; onClose: () => void }) {
  const [search, setSearch] = useState<ArchiveSearch>({});
  const events = useArchivedEvents(archive.id, search);
  let body;
  if (events.isPending) body = <Loading shape="list" label={evw("events.loading")} />;
  else if (events.data === undefined) body = <ApiProblem area="events" error={events.error} />;
  else
    body = (
      <EventRows
        caption={evw("events.older.openCaption", spanOf(archive))}
        items={events.items}
        end={
          <NextPageButton pages={events} area="events" auto={false}>
            {evw("events.list.older")}
          </NextPageButton>
        }
        onChain={({ correlationId }) => {
          setSearch({ correlationId });
        }}
      />
    );
  return (
    <>
      {body}
      <div className="ce-app-form__actions">
        <Button onClick={onClose}>{evw("events.older.close")}</Button>
        {search.correlationId === undefined ? null : (
          <Button
            onClick={() => {
              setSearch({});
            }}
          >
            {evw("events.older.all")}
          </Button>
        )}
      </div>
    </>
  );
}

function Archives({
  archives,
  onOpen,
}: {
  archives: ReturnType<typeof useEventArchives>;
  onOpen: (archive: EventArchive) => void;
}) {
  return (
    <Table
      end={
        <NextPageButton pages={archives} area="events">
          {evw("events.older.more")}
        </NextPageButton>
      }
    >
      <TableCaption>{evw("events.older.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{evw("events.older.span")}</TableHead>
          <TableHead>{evw("events.older.count")}</TableHead>
          <TableHead>{evw("events.older.open")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {archives.items.map((archive) => (
          <TableRow key={archive.id}>
            <TableCell>{evw("events.older.between", spanOf(archive))}</TableCell>
            <TableCell>{archive.events}</TableCell>
            <TableCell>
              <Button
                size="sm"
                aria-label={evw("events.older.openOne", spanOf(archive))}
                onClick={() => {
                  onOpen(archive);
                }}
              >
                {evw("events.older.open")}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function OlderEvents() {
  const [open, setOpen] = useState<EventArchive>();
  const archives = useEventArchives();
  let body;
  if (open !== undefined)
    body = (
      <ArchivedEvents
        archive={open}
        onClose={() => {
          setOpen(undefined);
        }}
      />
    );
  else if (archives.isPending) body = <Loading shape="list" label={evw("events.loading")} />;
  else if (archives.data === undefined) body = <ApiProblem area="events" error={archives.error} />;
  else if (archives.items.length === 0)
    body = (
      <EmptyState title={evw("events.older.emptyTitle")} text={evw("events.older.emptyText")} />
    );
  else body = <Archives archives={archives} onOpen={setOpen} />;
  return (
    <section className="ce-app-settings" aria-label={evw("events.older.heading")}>
      <h2 className="ui-title">{evw("events.older.heading")}</h2>
      <p className="ui-small">
        {evw("events.older.text", { live: EVENT_LIVE_DAYS, kept: EVENT_RETENTION_DAYS })}
      </p>
      {body}
    </section>
  );
}
