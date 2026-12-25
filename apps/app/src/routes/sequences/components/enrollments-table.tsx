/**
 * A sequence's enrolments: each contact with its state and why (held by a
 * reply, paused for an out-of-office until a date, stopped by a reply,
 * completed; AC-F032-2, AC-F032-3), how many of its version's steps were
 * sent, the version it runs (AC-F032-4), the mailbox it sends from and
 * when it last sent. A running or paused enrolment can be stopped.
 */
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
import { useWaitingLine } from "../../../components/waiting/waiting.ts";
import { sqw } from "./messages.ts";
import type { Enrolment, Mailbox } from "../queries.ts";
import { dateOf, stateOf } from "./labels.ts";

export interface EnrollmentsTableProps {
  enrolments: readonly Enrolment[];
  mailboxes: readonly Mailbox[];
  /** How many steps each version has, as far as known. */
  stepsOf: (version: number) => number | null;
  busy: boolean;
  onStop: (enrolment: Enrolment) => void;
}

function stateText(
  enrolment: Enrolment,
  waitingLine: (id: string) => string | undefined,
): string | undefined {
  const state = stateOf(enrolment);
  if (state.reason === null) return waitingLine(enrolment.id);
  if (enrolment.pauseReason === "out_of_office" && enrolment.resumeAt !== null)
    return sqw("sequences.pause.until", { date: dateOf(enrolment.resumeAt) });
  return sqw(state.reason);
}

export function EnrollmentsTable({
  enrolments,
  mailboxes,
  stepsOf,
  busy,
  onStop,
}: EnrollmentsTableProps) {
  const waitingLine = useWaitingLine();
  const addressOf = (id: string) =>
    mailboxes.find((mailbox) => mailbox.id === id)?.address ??
    sqw("sequences.enrolments.mailboxGone");
  return (
    <Table>
      <TableCaption>{sqw("sequences.enrolments.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{sqw("sequences.enrolments.column.contact")}</TableHead>
          <TableHead>{sqw("sequences.enrolments.column.status")}</TableHead>
          <TableHead>{sqw("sequences.enrolments.column.steps")}</TableHead>
          <TableHead>{sqw("sequences.enrolments.column.mailbox")}</TableHead>
          <TableHead>{sqw("sequences.enrolments.column.lastSent")}</TableHead>
          <TableHead aria-label={sqw("sequences.enrolments.column.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {enrolments.map((enrolment) => {
          const state = stateOf(enrolment);
          const total = stepsOf(enrolment.sequenceVersion);
          const live = enrolment.status === "active" || enrolment.status === "paused";
          const who = enrolment.name ?? enrolment.email;
          return (
            <TableRow key={enrolment.id}>
              <TableCell>
                <TableStack
                  primary={who}
                  secondary={enrolment.name === null ? undefined : enrolment.email}
                />
              </TableCell>
              <TableCell>
                <TableStack
                  primary={<StatusChip tone={state.tone}>{sqw(state.label)}</StatusChip>}
                  secondary={stateText(enrolment, waitingLine)}
                />
              </TableCell>
              <TableCell>
                <TableStack
                  primary={
                    total === null
                      ? sqw("sequences.enrolments.sent", { sent: enrolment.stepsSent })
                      : sqw("sequences.enrolments.sentOf", { sent: enrolment.stepsSent, total })
                  }
                  secondary={sqw("sequences.enrolments.version", {
                    version: enrolment.sequenceVersion,
                  })}
                />
              </TableCell>
              <TableCell>{addressOf(enrolment.mailboxId)}</TableCell>
              <TableCell>
                {enrolment.lastSentAt === null
                  ? sqw("sequences.enrolments.notYet")
                  : dateOf(enrolment.lastSentAt)}
              </TableCell>
              <TableCell>
                {live ? (
                  <Button
                    variant="quiet"
                    disabled={busy}
                    aria-label={sqw("sequences.enrolments.stopFor", { who })}
                    onClick={() => {
                      onStop(enrolment);
                    }}
                  >
                    {sqw("sequences.enrolments.stop")}
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
