/**
 * The mailboxes table (design/screens/Mailboxes.dc.html, Mailboxes): each
 * mailbox with how it connects, today's sends against today's cap, warm-up,
 * bounces over the last BOUNCE_PAUSE_WINDOW_DAYS and its status. A mailbox
 * the bounce rate paused offers Resume to its owner and to admins. A
 * mailbox you may read links to its conversations in the inbox.
 */
import { BOUNCE_PAUSE_WINDOW_DAYS } from "@ce/core/constants";
import {
  Button,
  Meter,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
  TextLink,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { mxw } from "../../components/messages.ts";
import type { MailboxHealth } from "../queries.ts";
import { percent, PROVIDER, statusOf } from "./labels.ts";

export interface MailboxesTableProps {
  mailboxes: readonly MailboxHealth[];
  busy: boolean;
  onResume: (mailbox: MailboxHealth) => void;
  /** Whether this person may resume it: the one who connected it, or an Owner or Admin. */
  mayResume: (mailbox: MailboxHealth) => boolean;
}

function connectionOf(mailbox: MailboxHealth): string {
  const provider = mxw(PROVIDER[mailbox.provider]);
  if (mailbox.access === "metadata") return mxw("mailboxes.private", { provider });
  return mailbox.visibility === "shared"
    ? mxw("mailboxes.shared", { provider })
    : mxw("mailboxes.personal", { provider });
}

function warmUpOf({ sending }: MailboxHealth): string {
  if (!sending.warming) return mxw("mailboxes.warmUp.complete");
  return mxw("mailboxes.warmUp.ramp", { cap: sending.dailyCap, step: sending.rampStepPerDay });
}

function SentToday({ mailbox }: { mailbox: MailboxHealth }) {
  const { slotsToday, dailyCap } = mailbox.sending;
  return (
    <span className="ce-mailboxes__sent">
      <span>{mxw("mailboxes.sentOf", { sent: slotsToday, cap: dailyCap })}</span>
      <Meter
        value={slotsToday}
        max={dailyCap}
        label={mxw("mailboxes.sentLabel", { address: mailbox.address })}
      />
    </span>
  );
}

export function MailboxesTable({ mailboxes, busy, onResume, mayResume }: MailboxesTableProps) {
  return (
    <Table>
      <TableCaption>{mxw("mailboxes.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{mxw("mailboxes.column.mailbox")}</TableHead>
          <TableHead>{mxw("mailboxes.column.sent")}</TableHead>
          <TableHead>{mxw("mailboxes.column.warmUp")}</TableHead>
          <TableHead>
            {mxw("mailboxes.column.bounces", { days: BOUNCE_PAUSE_WINDOW_DAYS })}
          </TableHead>
          <TableHead>{mxw("mailboxes.column.status")}</TableHead>
          <TableHead aria-label={mxw("mailboxes.column.actions")} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {mailboxes.map((mailbox) => {
          const status = statusOf(mailbox);
          const { bounces } = mailbox.sending;
          return (
            <TableRow key={mailbox.id}>
              <TableCell>
                <TableStack
                  primary={
                    mailbox.access === "full" ? (
                      <TextLink asChild>
                        <Link
                          to="/inbox"
                          search={{ mailbox: mailbox.id }}
                          aria-label={mxw("mailboxes.openInbox", { address: mailbox.address })}
                        >
                          {mailbox.address}
                        </Link>
                      </TextLink>
                    ) : (
                      mailbox.address
                    )
                  }
                  secondary={connectionOf(mailbox)}
                />
              </TableCell>
              <TableCell>
                <SentToday mailbox={mailbox} />
              </TableCell>
              <TableCell>{warmUpOf(mailbox)}</TableCell>
              <TableCell>
                {bounces.sent === 0 ? (
                  mxw("mailboxes.noSends")
                ) : (
                  <TableStack
                    primary={percent(bounces.rate)}
                    secondary={mxw("mailboxes.bouncesOf", {
                      bounced: bounces.bounced,
                      sent: bounces.sent,
                    })}
                  />
                )}
              </TableCell>
              <TableCell>
                <StatusChip tone={status.tone}>{mxw(status.label)}</StatusChip>
              </TableCell>
              <TableCell>
                {mailbox.sending.paused && mayResume(mailbox) ? (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      onResume(mailbox);
                    }}
                    aria-label={mxw("mailboxes.resumeFor", { address: mailbox.address })}
                  >
                    {mxw("mailboxes.resume")}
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
