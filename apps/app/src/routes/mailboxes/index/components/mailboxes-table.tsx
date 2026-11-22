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
import { t } from "../../../../messages/index.ts";
import type { MailboxHealth } from "../queries.ts";
import { percent, PROVIDER, statusOf } from "./labels.ts";

export interface MailboxesTableProps {
  mailboxes: readonly MailboxHealth[];
  busy: boolean;
  onResume: (mailbox: MailboxHealth) => void;
}

function connectionOf(mailbox: MailboxHealth): string {
  const provider = t(PROVIDER[mailbox.provider]);
  if (mailbox.access === "metadata") return t("mailboxes.private", { provider });
  return mailbox.visibility === "shared"
    ? t("mailboxes.shared", { provider })
    : t("mailboxes.personal", { provider });
}

function warmUpOf({ sending }: MailboxHealth): string {
  if (!sending.warming) return t("mailboxes.warmUp.complete");
  return t("mailboxes.warmUp.ramp", { cap: sending.dailyCap, step: sending.rampStepPerDay });
}

function SentToday({ mailbox }: { mailbox: MailboxHealth }) {
  const { slotsToday, dailyCap } = mailbox.sending;
  return (
    <span className="ce-mailboxes__sent">
      <span>{t("mailboxes.sentOf", { sent: slotsToday, cap: dailyCap })}</span>
      <Meter
        value={slotsToday}
        max={dailyCap}
        label={t("mailboxes.sentLabel", { address: mailbox.address })}
      />
    </span>
  );
}

export function MailboxesTable({ mailboxes, busy, onResume }: MailboxesTableProps) {
  return (
    <Table>
      <TableCaption>{t("mailboxes.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("mailboxes.column.mailbox")}</TableHead>
          <TableHead>{t("mailboxes.column.sent")}</TableHead>
          <TableHead>{t("mailboxes.column.warmUp")}</TableHead>
          <TableHead>{t("mailboxes.column.bounces", { days: BOUNCE_PAUSE_WINDOW_DAYS })}</TableHead>
          <TableHead>{t("mailboxes.column.status")}</TableHead>
          <TableHead aria-label={t("mailboxes.column.actions")} />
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
                          aria-label={t("mailboxes.openInbox", { address: mailbox.address })}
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
                  t("mailboxes.noSends")
                ) : (
                  <TableStack
                    primary={percent(bounces.rate)}
                    secondary={t("mailboxes.bouncesOf", {
                      bounced: bounces.bounced,
                      sent: bounces.sent,
                    })}
                  />
                )}
              </TableCell>
              <TableCell>
                <StatusChip tone={status.tone}>{t(status.label)}</StatusChip>
              </TableCell>
              <TableCell>
                {mailbox.sending.paused && mailbox.access === "full" ? (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      onResume(mailbox);
                    }}
                    aria-label={t("mailboxes.resumeFor", { address: mailbox.address })}
                  >
                    {t("mailboxes.resume")}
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
