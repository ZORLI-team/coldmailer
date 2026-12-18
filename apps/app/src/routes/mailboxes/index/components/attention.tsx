/**
 * What stops a mailbox's sends until someone acts, as a Banner each
 * (design/screens/Mailboxes.dc.html): a mailbox signed out says so and
 * offers Reconnect (the connect screen, AC-F018-1); one the bounce rate
 * paused says how many bounced and offers Resume (AC-F021-3). Nothing was
 * lost either way. One whose replies keep failing to be read says since
 * when, since a missed reply lets follow-ups go on (CR-139).
 */
import { Banner, Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { mxw } from "../../components/messages.ts";
import type { MailboxHealth } from "../queries.ts";
import { formatMoment } from "../../../../lib/format.ts";
import { needsAction, notRead, percent } from "./labels.ts";

export interface AttentionProps {
  mailboxes: readonly MailboxHealth[];
  busy: boolean;
  onResume: (mailbox: MailboxHealth) => void;
  /** Whether this person may resume it: the one who connected it, or an Owner or Admin. */
  mayResume: (mailbox: MailboxHealth) => boolean;
}

export function Attention(props: AttentionProps) {
  return (
    <>
      <Actions {...props} />
      {notRead(props.mailboxes).map((mailbox) => (
        <Banner key={`read-${mailbox.id}`}>
          <strong>{mxw("mailboxes.notRead.title", { address: mailbox.address })}</strong>{" "}
          {mxw("mailboxes.notRead.text", {
            since: formatMoment(mailbox.reading.failingSince ?? 0),
            code: mailbox.reading.errorCode ?? "",
          })}
        </Banner>
      ))}
    </>
  );
}

function Actions({ mailboxes, busy, onResume, mayResume }: AttentionProps) {
  return needsAction(mailboxes).map((mailbox) =>
    mailbox.status === "reconnect_needed" ? (
      <Banner
        key={mailbox.id}
        actions={
          <Button asChild variant="caution">
            <Link to="/mailboxes/connect">{mxw("mailboxes.reconnect")}</Link>
          </Button>
        }
      >
        <strong>{mxw("mailboxes.signedOut.title", { address: mailbox.address })}</strong>{" "}
        {mxw("mailboxes.signedOut.text")}
      </Banner>
    ) : (
      <Banner
        key={mailbox.id}
        actions={
          mayResume(mailbox) ? (
            <Button
              variant="caution"
              disabled={busy}
              onClick={() => {
                onResume(mailbox);
              }}
            >
              {mxw("mailboxes.resume")}
            </Button>
          ) : undefined
        }
      >
        <strong>{mxw("mailboxes.paused.title", { address: mailbox.address })}</strong>{" "}
        {mxw("mailboxes.paused.text", {
          bounced: mailbox.sending.bounces.bounced,
          sent: mailbox.sending.bounces.sent,
          rate: percent(mailbox.sending.bounces.rate),
          limit: percent(mailbox.sending.pauseRate),
        })}
      </Banner>
    ),
  );
}
