/**
 * One thread (design/screens/Main.dc.html's middle pane): its subject and
 * people, the label with the picker to change it, who works it in a shared
 * mailbox (CR-139), the agent's summary and
 * why, the messages, and the composer with the reply draft. Below the
 * desktop breakpoint the context pane opens as a drawer from here; on
 * phones a link goes back to the list.
 */
import { useMailboxes } from "../../../lib/mailboxes.ts";
import { PaneHeading } from "../../../components/layout/pane-heading.tsx";
import { Button, Icon, Loading, Sheet, SheetContent, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { t } from "../../../messages/index.ts";
import { iw } from "./messages.ts";
import { useThread, type InboxSearch } from "../queries.ts";
import { StuckSends } from "../../campaigns/components/stuck-send.tsx";
import { AssigneeControl } from "./assignee.tsx";
import { Composer } from "./composer.tsx";
import { ContextDetails, ContextPane } from "./context-pane.tsx";
import { IntentPicker } from "./intent-picker.tsx";
import { MessageList } from "./message-list.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { TriageSummary } from "./triage-summary.tsx";

export function ThreadPane({ search, threadId }: { search: InboxSearch; threadId: string }) {
  const view = useThread(threadId);
  const mailboxes = useMailboxes();
  const [details, setDetails] = useState(false);
  const back = (
    <TextLink asChild standalone size="small" className="ce-inbox__back">
      <Link to={APP_ROUTES.inbox} search={{ ...search, thread: undefined }}>
        {iw("inbox.thread.back")}
      </Link>
    </TextLink>
  );
  if (view.isPending)
    return (
      <section className="ce-inbox__thread" aria-label={iw("inbox.thread.loading")}>
        {back}
        <Loading shape="page" label={iw("inbox.thread.loading")} />
      </section>
    );
  if (view.isLoadingError)
    return (
      <section className="ce-inbox__thread" aria-label={iw("inbox.thread.problem")}>
        {back}
        <ApiProblem area="inbox" error={view.error} />
      </section>
    );
  const { thread, messages, triage } = view.data;
  const mailbox = mailboxes.data?.items.find((each) => each.id === thread.mailboxId);
  const subject = thread.subject === "" ? iw("inbox.row.noSubject") : thread.subject;
  return (
    <>
      <section className="ce-inbox__thread" aria-label={iw("inbox.thread.label", { subject })}>
        {back}
        <div className="ce-inbox__thread-head ce-app-pane__head">
          <div className="ce-inbox__title">
            <PaneHeading>{subject}</PaneHeading>
            <p className="ce-inbox__muted">
              {thread.participants.length === 0
                ? iw("inbox.row.nobody")
                : thread.participants.join(", ")}
            </p>
          </div>
          <div className="ce-inbox__thread-actions">
            {triage === null ? null : <IntentPicker threadId={thread.id} triage={triage} />}
            <Button
              className="ce-inbox__details"
              onClick={() => {
                setDetails(true);
              }}
            >
              <Icon name="companies" />
              {iw("inbox.context.open")}
            </Button>
          </div>
        </div>
        <AssigneeControl thread={thread} mailbox={mailbox} />
        <TriageSummary triage={triage} />
        <MessageList messages={messages} />
        <StuckSends threadId={thread.id} />
        <Composer threadId={thread.id} messages={messages} />
      </section>
      <ContextPane thread={thread} mailbox={mailbox} />
      <Sheet open={details} onOpenChange={setDetails}>
        <SheetContent title={iw("inbox.context.label")} closeLabel={t("app.close")}>
          <div className="ce-inbox__sheet">
            <ContextDetails thread={thread} mailbox={mailbox} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
