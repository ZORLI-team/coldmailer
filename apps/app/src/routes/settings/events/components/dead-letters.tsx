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
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { formatMoment } from "../../../../lib/format.ts";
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
  const event = letter.eventType ?? letter.eventId;
  if (letter.replayedAt !== null)
    return (
      <span className="ui-small">
        {evw("events.dead.replayedAt", { at: formatMoment(letter.replayedAt) })}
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
  const [status, setStatus] = useState<DeadLetterStatus>("unresolved");
  const letters = useDeadLetters(status, true);
  const replay = useReplay();
  const dismiss = useDismiss();
  let body;
  if (letters.isPending) body = <Loading shape="list" label={evw("events.loading")} />;
  else if (letters.isLoadingError) body = <ApiProblem area="events" error={letters.error} />;
  else if (letters.data.items.length === 0)
    body = <EmptyState title={evw("events.dead.emptyTitle")} text={evw("events.dead.emptyText")} />;
  else
    body = (
      <Table>
        <TableCaption>{evw("events.dead.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{evw("events.dead.event")}</TableHead>
            <TableHead>{evw("events.dead.handler")}</TableHead>
            <TableHead>{evw("events.dead.error")}</TableHead>
            <TableHead aria-label={evw("events.dead.replay")} />
          </TableRow>
        </TableHeader>
        <TableBody>
          {letters.data.items.map((letter) => (
            <TableRow key={letter.id}>
              <TableCell>
                <TableStack
                  primary={letter.eventType ?? letter.eventId}
                  secondary={letter.eventId}
                />
              </TableCell>
              <TableCell>
                <TableStack
                  primary={letter.handler}
                  secondary={evw("events.dead.attempts", {
                    attempts: letter.attempts,
                    at: formatMoment(letter.lastFailedAt),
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
      <ApiProblem area="events" error={replay.error ?? dismiss.error} />
    </section>
  );
}
