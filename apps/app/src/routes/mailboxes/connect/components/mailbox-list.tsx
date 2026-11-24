/**
 * The mailboxes connected so far: the member's own, private or shared, and
 * the ones teammates shared, each with its status. The member removes their
 * own after saying yes to what removal does (AC-F018-4).
 */
import { Button, Notice, Skeleton, StatusChip, toast } from "@ce/ui";
import { useState } from "react";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { t } from "../../../../messages/index.ts";
import { mt, type ConnectWord } from "./messages.ts";
import { useMailboxes, useRemove, type Mailbox } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

const STATUS: Readonly<
  Record<
    Mailbox["status"],
    { label: ConnectWord; tone: "positive" | "caution" | "waiting" | "neutral" }
  >
> = {
  connected: { label: "mailboxConnect.status.connected", tone: "positive" },
  degraded: { label: "mailboxConnect.status.degraded", tone: "caution" },
  reconnect_needed: { label: "mailboxConnect.status.reconnect_needed", tone: "caution" },
  awaiting_transfer: { label: "mailboxConnect.status.awaiting_transfer", tone: "waiting" },
  stopped: { label: "mailboxConnect.status.stopped", tone: "neutral" },
};

const PROVIDER: Readonly<Record<Mailbox["provider"], ConnectWord>> = {
  google: "mailboxConnect.provider.google",
  microsoft: "mailboxConnect.provider.microsoft",
  smtp: "mailboxConnect.provider.smtp",
};

function subOf(mailbox: Mailbox): string {
  const values = {
    provider: mt(PROVIDER[mailbox.provider]),
    visibility: mt(
      mailbox.visibility === "shared" ? "mailboxConnect.row.shared" : "mailboxConnect.row.private",
    ),
  };
  return mt(mailbox.mine ? "mailboxConnect.row.sub" : "mailboxConnect.row.subOther", values);
}

export function MailboxList() {
  const mailboxes = useMailboxes();
  const remove = useRemove();
  const [removing, setRemoving] = useState<Mailbox | null>(null);

  let body;
  if (mailboxes.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("app.loading")} />;
  else if (mailboxes.isError)
    body = (
      <Notice tone="caution" role="alert">
        {mt("mailboxConnect.connected.loadProblem")}
      </Notice>
    );
  else if (mailboxes.data.items.length === 0)
    body = <p className="ui-small">{mt("mailboxConnect.connected.empty")}</p>;
  else
    body = (
      <ul className="ce-app-settings__list">
        {mailboxes.data.items.map((mailbox) => {
          const status = STATUS[mailbox.status];
          return (
            <li key={mailbox.id} className="ce-app-settings__row">
              <div className="ce-app-settings__text">
                <span className="ce-app-settings__title">{mailbox.address}</span>
                <span className="ui-small">{subOf(mailbox)}</span>
              </div>
              <StatusChip tone={status.tone}>{mt(status.label)}</StatusChip>
              {mailbox.mine ? (
                <Button
                  aria-label={mt("mailboxConnect.removeNamed", { address: mailbox.address })}
                  onClick={() => {
                    setRemoving(mailbox);
                  }}
                >
                  {mt("mailboxConnect.remove")}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    );

  return (
    <section className="ce-app-settings" aria-label={mt("mailboxConnect.connected.heading")}>
      <h2 className="ui-title">{mt("mailboxConnect.connected.heading")}</h2>
      <ApiProblem area="mailboxConnect" error={remove.error} />
      {body}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={mt("mailboxConnect.removeTitle", { address: removing?.address ?? "" })}
        text={mt("mailboxConnect.removeText")}
        confirmLabel={mt("mailboxConnect.remove")}
        caution
        busy={remove.isPending}
        onConfirm={() => {
          if (removing === null) return;
          const { id, address } = removing;
          remove.mutate(
            { path: { id } },
            {
              onSettled: () => {
                setRemoving(null);
              },
              onSuccess: () => {
                toast(mt("mailboxConnect.removed", { address }));
              },
            },
          );
        }}
      />
    </section>
  );
}
