/**
 * The context beside a thread (design/screens/Main.dc.html's company
 * panel): the company the prospect writes from, who is in the thread, the
 * mailbox it came to and how long it runs. Company research, fit and
 * evidence join it when research is built (P2); until then it says so.
 */
import { EmptyState } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { InboxThread, Mailbox } from "../queries.ts";
import { domainOf, messageTime } from "./format.ts";

export interface ContextPaneProps {
  thread: InboxThread;
  mailbox: Mailbox | undefined;
}

export function ContextDetails({ thread, mailbox }: ContextPaneProps) {
  const [first] = thread.participants;
  return (
    <>
      <div>
        <h2 className="ui-heading">
          {first === undefined ? t("inbox.context.unknown") : domainOf(first)}
        </h2>
        <p className="ui-small ce-inbox__muted">{t("inbox.context.from")}</p>
      </div>
      <dl className="ce-inbox__facts">
        <div>
          <dt>{t("inbox.context.people")}</dt>
          <dd>
            {thread.participants.length === 0
              ? t("inbox.row.nobody")
              : thread.participants.join(", ")}
          </dd>
        </div>
        <div>
          <dt>{t("inbox.context.mailbox")}</dt>
          <dd>{mailbox?.address ?? t("inbox.context.unknown")}</dd>
        </div>
        <div>
          <dt>{t("inbox.context.messages")}</dt>
          <dd>{thread.messageCount}</dd>
        </div>
        <div>
          <dt>{t("inbox.context.lastActivity")}</dt>
          <dd>{messageTime(thread.lastActivityAt)}</dd>
        </div>
      </dl>
      <EmptyState title={t("inbox.context.researchTitle")} text={t("inbox.context.researchText")} />
    </>
  );
}

export function ContextPane(props: ContextPaneProps) {
  return (
    <aside className="ce-inbox__context" aria-label={t("inbox.context.label")}>
      <ContextDetails {...props} />
    </aside>
  );
}
