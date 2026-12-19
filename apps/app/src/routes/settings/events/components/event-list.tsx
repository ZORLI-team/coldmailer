/**
 * The workspace's events, newest first (CR-145, audit finding R6;
 * AC-F006-2): searched by type or by the chain (correlation) id, a page at
 * a time. Choosing an event's chain shows every event in it. Payloads stay
 * in the API (`GET /v1/events/{id}`); the list shows what happened, about
 * what, and when.
 */
import {
  Button,
  EmptyState,
  Field,
  Input,
  Loading,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { formatMoment } from "../../../../lib/format.ts";
import { useEvents, type EventRecord, type EventSearch } from "../queries.ts";
import { evw } from "./messages.ts";

function searchOf(type: string, correlationId: string): EventSearch {
  const search: { type?: string; correlationId?: string } = {};
  if (type.trim() !== "") search.type = type.trim();
  if (correlationId.trim() !== "") search.correlationId = correlationId.trim();
  return search;
}

function EventRows({
  items,
  onChain,
}: {
  items: readonly EventRecord[];
  onChain: (event: EventRecord) => void;
}) {
  return (
    <Table>
      <TableCaption>{evw("events.list.caption")}</TableCaption>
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
                primary={event.type}
                secondary={evw("events.list.recorded", { at: formatMoment(event.recordedAt) })}
              />
            </TableCell>
            <TableCell>{event.subject ?? evw("events.list.none")}</TableCell>
            <TableCell>
              <Button
                variant="quiet"
                size="sm"
                aria-label={evw("events.list.showChain", { event: event.type })}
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

export function EventList() {
  const [type, setType] = useState("");
  const [chain, setChain] = useState("");
  const [search, setSearch] = useState<EventSearch>({});
  const events = useEvents(search, true);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setSearch(searchOf(type, chain));
  };
  const next = events.data?.next ?? null;
  let body;
  if (events.isPending) body = <Loading shape="list" label={evw("events.loading")} />;
  else if (events.isError) body = <ApiProblem area="events" error={events.error} />;
  else if (events.data.items.length === 0)
    body = <EmptyState title={evw("events.list.emptyTitle")} text={evw("events.list.emptyText")} />;
  else
    body = (
      <EventRows
        items={events.data.items}
        onChain={(each) => {
          setType("");
          setChain(each.correlationId);
          setSearch({ correlationId: each.correlationId });
        }}
      />
    );
  return (
    <section className="ce-app-settings" aria-label={evw("events.list.heading")}>
      <h2 className="ui-title">{evw("events.list.heading")}</h2>
      <p className="ui-small">{evw("events.list.text")}</p>
      <form className="ce-app-form" aria-label={evw("events.list.search")} onSubmit={submit}>
        <Field label={evw("events.list.type")}>
          <Input
            value={type}
            onChange={(event) => {
              setType(event.target.value);
            }}
          />
        </Field>
        <Field label={evw("events.list.correlation")}>
          <Input
            value={chain}
            onChange={(event) => {
              setChain(event.target.value);
            }}
          />
        </Field>
        <div className="ce-app-form__actions">
          <Button type="submit" variant="primary">
            {evw("events.list.search")}
          </Button>
          <Button
            type="button"
            onClick={() => {
              setType("");
              setChain("");
              setSearch({});
            }}
          >
            {evw("events.list.clear")}
          </Button>
        </div>
      </form>
      {body}
      <div className="ce-app-form__actions">
        {search.before === undefined ? null : (
          <Button
            onClick={() => {
              setSearch({ ...search, before: undefined });
            }}
          >
            {evw("events.list.newest")}
          </Button>
        )}
        {next === null ? null : (
          <Button
            onClick={() => {
              setSearch({ ...search, before: next });
            }}
          >
            {evw("events.list.older")}
          </Button>
        )}
      </div>
    </section>
  );
}
