/**
 * The mailboxes connected so far: the member's own, private or shared, and
 * the ones teammates shared, each with its status. The member removes their
 * own after saying yes to what removal does (AC-F018-4).
 */
import { Button, Loading, Notice, StatusChip } from "@ce/ui";
import { useState } from "react";
import { t } from "../../../../messages/index.ts";
import { RemoveMailbox } from "../../components/remove-mailbox.tsx";
import { mt, type ConnectWord } from "./messages.ts";
import { useMailboxes, type Mailbox } from "../queries.ts";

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
  const [removing, setRemoving] = useState<Mailbox | null>(null);

  let body;
  if (mailboxes.isPending) body = <Loading shape="list" label={t("app.loading")} />;
  else if (mailboxes.isLoadingError)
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
      {body}
      {removing === null ? null : (
        <RemoveMailbox
          mailbox={removing}
          onClose={() => {
            setRemoving(null);
          }}
        />
      )}
    </section>
  );
}
