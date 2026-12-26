/**
 * The workspace's dead letters (CR-145, audit finding R6; AC-F005-4): events
 * a handler failed after every retry, newest first, waiting by default.
 * Sending one again runs only the handler that failed; it needs
 * `dead_letters.replay`, and an event that can no longer be read says so.
 */
import {
  Button,
  EmptyState,
  Loading,
  SegmentedControl,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
  toast,
} from "@ce/ui";
import { useState } from "react";
import { useApiClient } from "@ce/client";
import { useAges } from "../../../../lib/ages.ts";
import { bulkAction, BulkBar } from "../../../../components/bulk/bulk-bar.tsx";
import { PickAllHead, PickCell } from "../../../../components/bulk/pick.tsx";
import { NextPageButton } from "../../../../components/next-page-button.tsx";
import { useSelection } from "../../../../lib/selection.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import {
  useDeadLetters,
  useDismiss,
  useReplay,
  type DeadLetter,
  type DeadLetterStatus,
} from "../queries.ts";
import { evw } from "./messages.ts";

const STATUSES = [
  { value: "unresolved", label: evw("events.dead.unresolved") },
  { value: "replayed", label: evw("events.dead.replayed") },
  { value: "all", label: evw("events.dead.all") },
] as const;

const letterName = (letter: DeadLetter) => letter.eventType ?? letter.eventId;

function ReplayCell({
  letter,
  canReplay,
  replay,
  dismiss,
}: {
  letter: DeadLetter;
  canReplay: boolean;
  replay: ReturnType<typeof useReplay>;
  dismiss: ReturnType<typeof useDismiss>;
}) {
  const { moment } = useAges();
  const event = letterName(letter);
  if (letter.replayedAt !== null)
    return (
      <span className="ui-small">
        {evw("events.dead.replayedAt", { at: moment(letter.replayedAt) })}
      </span>
    );
  if (!letter.replayable)
    return (
      <>
        <span className="ui-small">{evw("events.dead.notReplayable")}</span>
        {canReplay ? (
          <Button
            variant="secondary"
            size="sm"
            busy={dismiss.isPending && dismiss.variables.path.id === letter.id}
            aria-label={evw("events.dead.dismissOne", { event, handler: letter.handler })}
            onClick={() => {
              dismiss.mutate({ path: { id: letter.id } });
            }}
          >
            {evw("events.dead.dismiss")}
          </Button>
        ) : null}
      </>
    );
  if (!canReplay) return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      busy={replay.isPending && replay.variables.path.id === letter.id}
      disabled={replay.isPending}
      aria-label={evw("events.dead.replayOne", { event, handler: letter.handler })}
      onClick={() => {
        replay.mutate(
          { path: { id: letter.id } },
          {
            onSuccess: () => {
              toast(evw("events.dead.replayDone"));
            },
          },
        );
      }}
    >
      {evw("events.dead.replay")}
    </Button>
  );
}

export function DeadLetters({ canReplay }: { canReplay: boolean }) {
  const { moment } = useAges();
  const [status, setStatus] = useState<DeadLetterStatus>("unresolved");
  const letters = useDeadLetters(status);
  const replay = useReplay();
  const dismiss = useDismiss();
  const client = useApiClient();
  const selection = useSelection(
    letters.items,
    ({ id }) => id,
    ({ replayedAt }) => replayedAt === null,
  );
  let body;
  if (letters.isPending) body = <Loading shape="list" label={evw("events.loading")} />;
  else if (letters.data === undefined) body = <ApiProblem area="events" error={letters.error} />;
  else if (letters.items.length === 0)
    body = <EmptyState title={evw("events.dead.emptyTitle")} text={evw("events.dead.emptyText")} />;
  else
    body = (
      <Table
        end={
          <NextPageButton pages={letters} area="events" auto={false}>
            {evw("events.dead.more")}
          </NextPageButton>
        }
      >
        <TableCaption>{evw("events.dead.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            {canReplay ? <PickAllHead selection={selection} /> : null}
            <TableHead>{evw("events.dead.event")}</TableHead>
            <TableHead>{evw("events.dead.handler")}</TableHead>
            <TableHead>{evw("events.dead.error")}</TableHead>
            <TableHead aria-label={evw("events.dead.replay")} />
          </TableRow>
        </TableHeader>
        <TableBody>
          {letters.items.map((letter) => (
            <TableRow key={letter.id} aria-selected={selection.has(letter) || undefined}>
              {canReplay ? (
                <PickCell selection={selection} row={letter} name={letterName(letter)} />
              ) : null}
              <TableCell>
                <TableStack primary={letterName(letter)} secondary={letter.eventId} />
              </TableCell>
              <TableCell>
                <TableStack
                  primary={letter.handler}
                  secondary={evw("events.dead.attempts", {
                    attempts: letter.attempts,
                    at: moment(letter.lastFailedAt),
                  })}
                />
              </TableCell>
              <TableCell>
                <TableStack primary={letter.errorCode} secondary={letter.errorMessage} />
              </TableCell>
              <TableCell>
                <ReplayCell
                  letter={letter}
                  canReplay={canReplay}
                  replay={replay}
                  dismiss={dismiss}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <section className="ce-app-settings" aria-label={evw("events.dead.heading")}>
      <h2 className="ui-title">{evw("events.dead.heading")}</h2>
      <p className="ui-small">{evw("events.dead.text")}</p>
      <SegmentedControl
        label={evw("events.dead.show")}
        options={STATUSES}
        value={status}
        onValueChange={setStatus}
      />
      {body}
      <BulkBar
        selection={selection}
        nameOf={letterName}
        area="events"
        refresh={["listDeadLetters", "listEvents"]}
        actions={[
          bulkAction<DeadLetter>({
            label: evw("events.dead.replay"),
            fits: ({ replayable }) => replayable,
            run: ({ id }) => client.call("replayDeadLetter", { path: { id } }),
            done: (count) => evw("events.dead.replayMany", { count }),
          }),
          bulkAction<DeadLetter>({
            label: evw("events.dead.dismiss"),
            // As in its row: one that can be sent again is not dismissed.
            fits: ({ replayable }) => !replayable,
            run: ({ id }) => client.call("dismissDeadLetter", { path: { id } }),
            done: (count) => evw("events.dead.dismissMany", { count }),
          }),
        ]}
      />
      <ApiProblem area="events" error={replay.error ?? dismiss.error} />
    </section>
  );
}
