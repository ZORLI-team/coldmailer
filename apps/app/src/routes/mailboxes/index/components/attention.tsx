/**
 * What stops a mailbox's sends until someone acts, as a Banner each
 * (design/screens/Mailboxes.dc.html): a mailbox signed out says so and
 * offers Reconnect (the connect screen, AC-F018-1); one a limit paused
 * says how many bounced, were refused or were reported as spam and offers Resume (AC-F021-3). Nothing was
 * lost either way. One whose replies keep failing to be read says since
 * when, since a missed reply lets follow-ups go on (CR-139). One whose sign-in
 * keeps failing, or whose owner left, says so and where it is fixed (CR-226).
 */
import { Banner, Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useAges } from "../../../../lib/ages.ts";
import { mxw } from "../../components/messages.ts";
import type { MailboxHealth } from "../queries.ts";
import { needsAction, notRead, pausedWords } from "./labels.ts";

export interface AttentionProps {
  mailboxes: readonly MailboxHealth[];
  busy: boolean;
  onResume: (mailbox: MailboxHealth) => void;
  /** Whether this person may resume it: the one who connected it, or an Owner or Admin. */
  mayResume: (mailbox: MailboxHealth) => boolean;
}

export function Attention(props: AttentionProps) {
  const { moment } = useAges();
  return (
    <>
      <Actions {...props} />
      <Troubled mailboxes={props.mailboxes} />
      {notRead(props.mailboxes).map((mailbox) => (
        <Banner key={`read-${mailbox.id}`}>
          <strong>{mxw("mailboxes.notRead.title", { address: mailbox.address })}</strong>{" "}
          {mxw("mailboxes.notRead.text", {
            since: moment(mailbox.reading.failingSince ?? 0),
            code: mailbox.reading.errorCode ?? "",
          })}
        </Banner>
      ))}
    </>
  );
}

/** Those a chip alone left unexplained (CR-226): a sign-in failing, or an owner gone. */
function Troubled({ mailboxes }: Pick<AttentionProps, "mailboxes">) {
  return mailboxes.map((mailbox) => {
    if (mailbox.status === "awaiting_transfer")
      return (
        <Banner
          key={`transfer-${mailbox.id}`}
          actions={
            <Button asChild>
              <Link to={APP_ROUTES.settings}>{mxw("mailboxes.transfer.open")}</Link>
            </Button>
          }
        >
          <strong>{mxw("mailboxes.transfer.title", { address: mailbox.address })}</strong>{" "}
          {mxw("mailboxes.transfer.text")}
        </Banner>
      );
    if (mailbox.status !== "degraded") return null;
    const byApp = mailbox.provider === "google";
    return (
      <Banner
        key={`degraded-${mailbox.id}`}
        actions={
          byApp ? (
            <Button asChild>
              <Link to={APP_ROUTES.providerApps}>{mxw("mailboxes.degraded.open")}</Link>
            </Button>
          ) : undefined
        }
      >
        <strong>{mxw("mailboxes.degraded.title", { address: mailbox.address })}</strong>{" "}
        {mxw("mailboxes.degraded.text")} {byApp ? mxw("mailboxes.degraded.app") : null}
      </Banner>
    );
  });
}

function Actions({ mailboxes, busy, onResume, mayResume }: AttentionProps) {
  return needsAction(mailboxes).map((mailbox) =>
    mailbox.status === "reconnect_needed" ? (
      <Banner
        key={mailbox.id}
        actions={
          mailbox.mine ? (
            <Button asChild variant="caution">
              <Link
                to={APP_ROUTES.connectMailbox}
                search={mailbox.provider === "microsoft" ? {} : { provider: mailbox.provider }}
              >
                {mxw("mailboxes.reconnect")}
              </Link>
            </Button>
          ) : undefined
        }
      >
        <strong>{mxw("mailboxes.signedOut.title", { address: mailbox.address })}</strong>{" "}
        {mxw(mailbox.mine ? "mailboxes.signedOut.text" : "mailboxes.signedOut.theirs")}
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
        <strong>{pausedWords(mailbox).title}</strong> {pausedWords(mailbox).text}
      </Banner>
    ),
  );
}
