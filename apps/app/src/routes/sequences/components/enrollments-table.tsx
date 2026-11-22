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
import { t } from "../../../messages/index.ts";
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

function stateText(enrolment: Enrolment): string | undefined {
  const state = stateOf(enrolment);
  if (state.reason === null) return undefined;
  if (enrolment.pauseReason === "out_of_office" && enrolment.resumeAt !== null)
    return t("sequences.pause.until", { date: dateOf(enrolment.resumeAt) });
  return t(state.reason);
}

export function EnrollmentsTable({
  enrolments,
  mailboxes,
  stepsOf,
  busy,
  onStop,
}: EnrollmentsTableProps) {
  const addressOf = (id: string) =>
    mailboxes.find((mailbox) => mailbox.id === id)?.address ??
    t("sequences.enrolments.mailboxGone");
  return (
    <Table>
      <TableCaption>{t("sequences.enrolments.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("sequences.enrolments.column.contact")}</TableHead>
          <TableHead>{t("sequences.enrolments.column.status")}</TableHead>
          <TableHead>{t("sequences.enrolments.column.steps")}</TableHead>
          <TableHead>{t("sequences.enrolments.column.mailbox")}</TableHead>
          <TableHead>{t("sequences.enrolments.column.lastSent")}</TableHead>
          <TableHead aria-label={t("sequences.enrolments.column.actions")} />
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
                  primary={<StatusChip tone={state.tone}>{t(state.label)}</StatusChip>}
                  secondary={stateText(enrolment)}
                />
              </TableCell>
              <TableCell>
                <TableStack
                  primary={
                    total === null
                      ? t("sequences.enrolments.sent", { sent: enrolment.stepsSent })
                      : t("sequences.enrolments.sentOf", { sent: enrolment.stepsSent, total })
                  }
                  secondary={t("sequences.enrolments.version", {
                    version: enrolment.sequenceVersion,
                  })}
                />
              </TableCell>
              <TableCell>{addressOf(enrolment.mailboxId)}</TableCell>
              <TableCell>
                {enrolment.lastSentAt === null
                  ? t("sequences.enrolments.notYet")
                  : dateOf(enrolment.lastSentAt)}
              </TableCell>
              <TableCell>
                {live ? (
                  <Button
                    variant="quiet"
                    disabled={busy}
                    aria-label={t("sequences.enrolments.stopFor", { who })}
                    onClick={() => {
                      onStop(enrolment);
                    }}
                  >
                    {t("sequences.enrolments.stop")}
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
