/**
 * A sequence's enrolments: each contact with its state and why (held by a
 * reply, paused for an out-of-office until a date, stopped by a reply,
 * completed; AC-F032-2, AC-F032-3), how many of its version's steps were
 * sent, the version it runs (AC-F032-4), the mailbox it sends from and
 * when it last sent and when the next email goes (CR-204). A running or paused enrolment can be stopped.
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
import { Age } from "../../../components/time-zone/age.tsx";
import { useWaitingLine } from "../../../components/waiting/waiting.ts";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { lw } from "../../campaigns/components/messages.ts";
import type { ReactNode } from "react";
import { PickAllHead, PickCell } from "../../../components/bulk/pick.tsx";
import { useSelection } from "../../../lib/selection.ts";
import { isLive, nameOf, StopBar } from "./stop-bar.tsx";
import { sqw } from "./messages.ts";
import type { Enrolment, Mailbox } from "../queries.ts";
import { stateOf } from "./labels.ts";
import { stateText } from "./state-text.ts";

export interface EnrollmentsTableProps {
  enrolments: readonly Enrolment[];
  mailboxes: readonly Mailbox[];
  /** How many steps each version has, as far as known. */
  stepsOf: (version: number) => number | null;
  busy: boolean;
  /** The way to the next page. */
  end: ReactNode;
  onStop: (enrolment: Enrolment) => void;
}

export function EnrollmentsTable({
  enrolments,
  mailboxes,
  stepsOf,
  busy,
  end,
  onStop,
}: EnrollmentsTableProps) {
  const waitingLine = useWaitingLine();
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const addressOf = (id: string) =>
    mailboxes.find((mailbox) => mailbox.id === id)?.address ??
    sqw("sequences.enrolments.mailboxGone");
  const selection = useSelection(enrolments, ({ id }) => id, isLive);
  return (
    <>
      <Table end={end}>
        <TableCaption>{sqw("sequences.enrolments.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            {may ? <PickAllHead selection={selection} /> : null}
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
            const live = isLive(enrolment);
            const who = nameOf(enrolment);
            return (
              <TableRow key={enrolment.id} aria-selected={selection.has(enrolment) || undefined}>
                {may ? <PickCell selection={selection} row={enrolment} name={who} /> : null}
                <TableCell>
                  <TableStack
                    primary={who}
                    secondary={enrolment.name === null ? undefined : enrolment.email}
                  />
                </TableCell>
                <TableCell>
                  <TableStack
                    primary={
                      enrolment.needsALook ? (
                        <StatusChip tone="caution">{lw("campaigns.stuck.chip")}</StatusChip>
                      ) : (
                        <StatusChip tone={state.tone}>{sqw(state.label)}</StatusChip>
                      )
                    }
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
                  {enrolment.lastSentAt === null ? (
                    sqw("sequences.enrolments.notYet")
                  ) : (
                    <Age at={enrolment.lastSentAt} />
                  )}
                </TableCell>
                <TableCell>
                  {live && may ? (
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
      <StopBar selection={selection} />
    </>
  );
}
