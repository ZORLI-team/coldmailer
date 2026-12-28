/**
 * `/mailboxes` (F-018, F-021, F-022 screens: Mailboxes and domains, from
 * design/screens/Mailboxes.dc.html; T-040): every mailbox with today's
 * sends against its cap, warm-up, bounces and health; what needs someone
 * (a mailbox to reconnect, one the bounce rate paused) with its fix; pausing
 * and resuming a mailbox's sends (CR-168); the
 * sending domains' checks; who sees each of your own mailboxes (F-013);
 * signatures, a test email to yourself and reading a mailbox now (CR-163);
 * and the ways to connect a mailbox and to fix a domain. The screen's parts
 * live in `./index/`.
 */
import { Button, EmptyState, Loading, toast } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import {
  MAILBOXES_CONNECT,
  OWNERSHIP_MANAGE,
  RESOURCES_SHARE,
  SETTINGS_UPDATE,
} from "@ce/core/permissions";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { useHolds } from "../../lib/access.ts";
import { mxw } from "./components/messages.ts";
import { Attention } from "./index/components/attention.tsx";
import { BounceLimitsDialog } from "./index/components/bounce-limits-dialog.tsx";
import { DomainsSummary } from "./index/components/domains-summary.tsx";
import type { MailboxActions } from "./index/components/mailbox-menu.tsx";
import { MailboxesTable } from "./index/components/mailboxes-table.tsx";
import { RemoveMailbox } from "./components/remove-mailbox.tsx";
import { PlacementDialog } from "./index/components/placement-dialog.tsx";
import { SenderDialog } from "./index/components/sender-dialog.tsx";
import { SignatureDialog } from "./index/components/signature-dialog.tsx";
import { TestEmailDialog } from "./index/components/test-email-dialog.tsx";
import { SharingDialog, SharingProblem } from "./index/components/sharing.tsx";
import { WaitingEmails } from "./index/components/waiting-emails.tsx";
import { useMailboxesStyles } from "../../styles/screens/mailboxes.ts";
import { CountedDayNote } from "../../components/time-zone/own-time.tsx";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import {
  useMailboxHealth,
  usePause,
  useResume,
  useShare,
  useSyncNow,
  type MailboxHealth,
} from "./index/queries.ts";

export const Route = createFileRoute("/mailboxes/")({
  component: MailboxesScreen,
});

/** The dialog that is open: a signature (null for one's own), or a test from a mailbox. */
type OpenDialog =
  | { readonly kind: "signature"; readonly mailbox: MailboxHealth | null }
  | {
      readonly kind: "sender" | "limits" | "test" | "placement" | "remove";
      readonly mailbox: MailboxHealth;
    };

function MailboxesScreen() {
  useMailboxesStyles();
  const health = useMailboxHealth();
  const pause = usePause();
  const resume = useResume();
  const sync = useSyncNow();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const close = () => {
    setDialog(null);
  };
  const share = useShare();
  const [sharing, setSharing] = useState<MailboxHealth | null>(null);
  // The server lets the one who connected a mailbox, or an Owner or Admin, pause and resume it.
  const admin = useHolds(OWNERSHIP_MANAGE) === true;
  const setsLimits = useHolds(SETTINGS_UPDATE) === true;
  const mayResume = (mailbox: MailboxHealth) => mailbox.mine || admin;
  // Only the one who connected a mailbox decides who sees its mail.
  const shares = useHolds(RESOURCES_SHARE) !== false;
  const mayShare = (mailbox: MailboxHealth) => mailbox.mine && shares;
  const onResume = (mailbox: MailboxHealth) => {
    resume.mutate(
      { path: { id: mailbox.id } },
      {
        onSuccess: () => {
          const byPerson = mailbox.sending.pauseReason === "manual";
          toast(
            mxw(byPerson ? "mailboxes.resumedByPerson" : "mailboxes.resumed", {
              address: mailbox.address,
            }),
          );
        },
      },
    );
  };
  const onPause = ({ id, address }: MailboxHealth) => {
    pause.mutate(
      { path: { id } },
      {
        onSuccess: () => {
          toast(mxw("mailboxes.pausedDone", { address }));
        },
      },
    );
  };
  const actions: MailboxActions = {
    onSignature: (mailbox) => {
      setDialog({ kind: "signature", mailbox });
    },
    onSender: (mailbox) => {
      setDialog({ kind: "sender", mailbox });
    },
    onLimits: setsLimits
      ? (mailbox) => {
          setDialog({ kind: "limits", mailbox });
        }
      : undefined,
    onTest: (mailbox) => {
      setDialog({ kind: "test", mailbox });
    },
    onPlacement: (mailbox) => {
      setDialog({ kind: "placement", mailbox });
    },
    onRemove: (mailbox) => {
      setDialog({ kind: "remove", mailbox });
    },
    onSync: ({ id, address }) => {
      sync.mutate(
        { path: { id } },
        {
          onSuccess: ({ mailbox }) => {
            const read = mailbox.reading.failingSince === null;
            toast(mxw(read ? "mailboxes.sync.done" : "mailboxes.sync.failed", { address }));
          },
        },
      );
    },
  };

  let body;
  if (health.isPending) body = <Loading shape="list" label={mxw("mailboxes.loading")} />;
  else if (health.isLoadingError) body = <ApiProblem area="mailboxes" error={health.error} />;
  else if (health.data.items.length === 0)
    body = <EmptyState title={mxw("mailboxes.emptyTitle")} text={mxw("mailboxes.emptyText")} />;
  else
    body = (
      <>
        <Attention
          mailboxes={health.data.items}
          busy={resume.isPending}
          onResume={onResume}
          mayResume={mayResume}
        />
        <ApiProblem area="mailboxes" error={pause.error ?? resume.error ?? sync.error} />
        <section className="ce-app-settings" aria-label={mxw("mailboxes.heading")}>
          <div className="ce-mailboxes__head">
            <h2 className="ui-title">{mxw("mailboxes.heading")}</h2>
            <Button
              onClick={() => {
                setDialog({ kind: "signature", mailbox: null });
              }}
            >
              {mxw("mailboxes.signature.own")}
            </Button>
          </div>
          <SharingProblem error={share.error} />
          <MailboxesTable
            mailboxes={health.data.items}
            busy={pause.isPending || resume.isPending || sync.isPending}
            onPause={onPause}
            onResume={onResume}
            mayResume={mayResume}
            actions={actions}
            onShare={setSharing}
            mayShare={mayShare}
          />
          <CountedDayNote />
        </section>
        <WaitingEmails />
        <SharingDialog
          mailbox={sharing}
          share={share}
          onClose={() => {
            setSharing(null);
          }}
        />
      </>
    );

  return (
    <div className="ce-app-page">
      <PageHeader
        title={mxw("mailboxes.title")}
        text={mxw("mailboxes.text")}
        actions={
          <Button asChild variant="primary">
            <Link to={APP_ROUTES.connectMailbox}>{mxw(MAILBOXES_CONNECT)}</Link>
          </Button>
        }
      />
      {body}
      <DomainsSummary />
      {dialog?.kind === "signature" ? (
        <SignatureDialog mailbox={dialog.mailbox} onClose={close} />
      ) : null}
      {dialog?.kind === "sender" ? <SenderDialog mailbox={dialog.mailbox} onClose={close} /> : null}
      {dialog?.kind === "limits" ? (
        <BounceLimitsDialog mailbox={dialog.mailbox} onClose={close} />
      ) : null}
      {dialog?.kind === "remove" ? (
        <RemoveMailbox mailbox={dialog.mailbox} onClose={close} />
      ) : null}
      {dialog?.kind === "placement" ? (
        <PlacementDialog mailbox={dialog.mailbox} onClose={close} />
      ) : null}
      {dialog?.kind === "test" ? (
        <TestEmailDialog mailbox={dialog.mailbox} onClose={close} />
      ) : null}
    </div>
  );
}
