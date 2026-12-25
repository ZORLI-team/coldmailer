/**
 * The mailboxes table (design/screens/Mailboxes.dc.html, Mailboxes): each
 * mailbox with how it connects, today's sends against today's cap, warm-up,
 * bounces over the last BOUNCE_PAUSE_WINDOW_DAYS and its status. A mailbox
 * offers Pause, or Resume while paused, to its owner and to admins (CR-168); your own
 * mailbox offers Share, or Make private once it is shared (AC-F013-2). A
 * mailbox you may read links to its conversations in the inbox, and has a
 * menu with its signature, a test email and reading it now (CR-163).
 */
import { BOUNCE_PAUSE_WINDOW_DAYS } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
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
import { useViewport } from "../../../../components/layout/viewport.ts";
import { mxw } from "../../components/messages.ts";
import type { MailboxHealth } from "../queries.ts";
import { MailboxMenu, type MailboxActions } from "./mailbox-menu.tsx";
import { percent, PROVIDER, statusOf } from "./labels.ts";

export interface MailboxesTableProps {
  mailboxes: readonly MailboxHealth[];
  busy: boolean;
  onPause: (mailbox: MailboxHealth) => void;
  onResume: (mailbox: MailboxHealth) => void;
  /** Whether this person may pause and resume it: the one who connected it, or an Owner or Admin. */
  mayResume: (mailbox: MailboxHealth) => boolean;
  actions: MailboxActions;
  /** Asks to share the mailbox, or to make a shared one private. */
  onShare: (mailbox: MailboxHealth) => void;
  /** Whether this person may change who sees it: only the one who connected it. */
  mayShare: (mailbox: MailboxHealth) => boolean;
}

function connectionOf(mailbox: MailboxHealth): string {
  const provider = mxw(PROVIDER[mailbox.provider]);
  if (mailbox.access === "metadata") return mxw("mailboxes.private", { provider });
  if (mailbox.visibility !== "shared") return mxw("mailboxes.personal", { provider });
  return mxw(mailbox.mine ? "mailboxes.shared" : "mailboxes.sharedByTeammate", { provider });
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

/** Pause sending, or Resume while the bounce rate or a person keeps it paused. */
function PauseButton({
  mailbox,
  busy,
  onPause,
  onResume,
}: Pick<MailboxesTableProps, "busy" | "onPause" | "onResume"> & { mailbox: MailboxHealth }) {
  const { paused } = mailbox.sending;
  return (
    <Button
      disabled={busy}
      onClick={() => {
        (paused ? onResume : onPause)(mailbox);
      }}
      aria-label={mxw(paused ? "mailboxes.resumeFor" : "mailboxes.pauseFor", {
        address: mailbox.address,
      })}
    >
      {mxw(paused ? "mailboxes.unpause" : "mailboxes.pause")}
    </Button>
  );
}

function ShareButton({
  mailbox,
  onShare,
}: {
  mailbox: MailboxHealth;
  onShare: (mailbox: MailboxHealth) => void;
}) {
  const shared = mailbox.visibility === "shared";
  return (
    <Button
      onClick={() => {
        onShare(mailbox);
      }}
      aria-label={mxw(shared ? "mailboxes.unshareNamed" : "mailboxes.shareNamed", {
        address: mailbox.address,
      })}
    >
      {mxw(shared ? "mailboxes.unshare" : "mailboxes.share")}
    </Button>
  );
}

export function MailboxesTable({
  mailboxes,
  busy,
  onPause,
  onResume,
  mayResume,
  actions,
  onShare,
  mayShare,
}: MailboxesTableProps) {
  // A tablet has no room for a column of buttons: they stand under the status.
  const tablet = useViewport() === "tablet";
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
          {tablet ? null : <TableHead aria-label={mxw("mailboxes.column.actions")} />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {mailboxes.map((mailbox) => {
          const status = statusOf(mailbox);
          const { bounces } = mailbox.sending;
          const buttons = (
            <span className="ce-mailboxes__actions">
              {mayResume(mailbox) ? (
                <PauseButton mailbox={mailbox} busy={busy} onPause={onPause} onResume={onResume} />
              ) : null}
              {mayShare(mailbox) ? <ShareButton mailbox={mailbox} onShare={onShare} /> : null}
              {mailbox.access === "full" ? (
                <MailboxMenu mailbox={mailbox} busy={busy} actions={actions} />
              ) : null}
            </span>
          );
          return (
            <TableRow key={mailbox.id}>
              <TableCell>
                <TableStack
                  primary={
                    mailbox.access === "full" ? (
                      <TextLink asChild>
                        <Link
                          to={APP_ROUTES.inbox}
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
                {tablet ? buttons : null}
              </TableCell>
              {tablet ? null : <TableCell>{buttons}</TableCell>}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
