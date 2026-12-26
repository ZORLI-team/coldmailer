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
  const next = events.data?.nextCursor ?? null;
  let body;
  if (events.isPending) body = <Loading shape="list" label={evw("events.loading")} />;
  else if (events.isLoadingError) body = <ApiProblem area="events" error={events.error} />;
  else
    body = (
      <EventRows
        caption={evw("events.older.openCaption", spanOf(archive))}
        items={events.data.items}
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
        {search.correlationId === undefined && search.cursor === undefined ? null : (
          <Button
            onClick={() => {
              setSearch({});
            }}
          >
            {evw("events.older.all")}
          </Button>
        )}
        {next === null ? null : (
          <Button
            onClick={() => {
              setSearch({ ...search, cursor: next });
            }}
          >
            {evw("events.list.older")}
          </Button>
        )}
      </div>
    </>
  );
}

function Archives({
  items,
  onOpen,
}: {
  items: readonly EventArchive[];
  onOpen: (archive: EventArchive) => void;
}) {
  return (
    <Table>
      <TableCaption>{evw("events.older.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{evw("events.older.span")}</TableHead>
          <TableHead>{evw("events.older.count")}</TableHead>
          <TableHead>{evw("events.older.open")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((archive) => (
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
  const [cursor, setCursor] = useState<string>();
  const [open, setOpen] = useState<EventArchive>();
  const archives = useEventArchives(cursor);
  const next = archives.data?.nextCursor ?? null;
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
  else if (archives.isLoadingError) body = <ApiProblem area="events" error={archives.error} />;
  else if (archives.data.items.length === 0)
    body = (
      <EmptyState title={evw("events.older.emptyTitle")} text={evw("events.older.emptyText")} />
    );
  else body = <Archives items={archives.data.items} onOpen={setOpen} />;
  return (
    <section className="ce-app-settings" aria-label={evw("events.older.heading")}>
      <h2 className="ui-title">{evw("events.older.heading")}</h2>
      <p className="ui-small">
        {evw("events.older.text", { live: EVENT_LIVE_DAYS, kept: EVENT_RETENTION_DAYS })}
      </p>
      {body}
      {open !== undefined || next === null ? null : (
        <div className="ce-app-form__actions">
          <Button
            onClick={() => {
              setCursor(next);
            }}
          >
            {evw("events.older.more")}
          </Button>
        </div>
      )}
    </section>
  );
}
