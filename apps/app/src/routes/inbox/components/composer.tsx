/**
 * The reply area under a thread (F-030): the newest draft in whichever state
 * it is: being written, waiting for your input or approval, approved and
 * inside its undo window, sending, sent (with what you changed), discarded,
 * or none for a reply that needs no answer. A sent reply can be saved as
 * an offer's approved answer (AC-F033-3, `composer-actions.tsx`).
 */
import { Notice, Skeleton } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import { useMailboxes, useThreadDraft, type InboxMessage } from "../queries.ts";
import { SaveAnswer } from "./composer-actions.tsx";
import { StuckSends } from "../../campaigns/components/stuck-send.tsx";
import { DraftDiff } from "./draft-diff.tsx";
import { DraftEditor } from "./draft-editor.tsx";
import { DraftHeld } from "./draft-held.tsx";
import { clockTime, messageTime } from "./format.ts";
import { LetterText } from "./letter-text.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface ComposerProps {
  threadId: string;
  messages: readonly InboxMessage[];
}

export function Composer({ threadId, messages }: ComposerProps) {
  const answer = useThreadDraft(threadId);
  const mailboxes = useMailboxes();
  if (answer.isPending)
    return <Skeleton className="ce-app-skeleton--row" aria-label={t("inbox.composer.loading")} />;
  if (answer.isError) return <ApiProblem area="inbox" error={answer.error} />;
  const { draft } = answer.data;
  if (draft === null) return <Notice>{t("inbox.composer.none")}</Notice>;
  const from = mailboxes.data?.items.find((mailbox) => mailbox.id === draft.mailboxId)?.address;
  const address = from ?? null;
  switch (draft.status) {
    case "drafting":
      return (
        <Notice tone="agent" title={t("inbox.drafting.title")}>
          {t("inbox.drafting.text")}
        </Notice>
      );
    case "needs_input":
    case "needs_approval":
      return (
        <DraftEditor
          key={`${draft.id}:${String(draft.version)}`}
          draft={draft}
          from={address}
          messages={messages}
        />
      );
    case "approved":
      return <DraftHeld key={draft.approval?.id ?? draft.id} draft={draft} from={address} />;
    case "sending":
      return (
        <>
          <StuckSends keys={[`${draft.id}:${String(draft.version)}`]} />
          <DraftHeld key={draft.approval?.id ?? draft.id} draft={draft} from={address} />
        </>
      );
    case "sent": {
      const { approval } = draft;
      return (
        <section className="ce-inbox__composer" aria-label={t("inbox.composer.label")}>
          <Notice title={t("inbox.sent.title")}>
            {approval?.sentAt === null || approval === null
              ? t("inbox.sent.text")
              : t("inbox.sent.textAt", {
                  sent: messageTime(approval.sentAt),
                  approved: clockTime(approval.approvedAt),
                })}
          </Notice>
          <LetterText text={draft.body ?? ""} />
          {approval === null ? null : <DraftDiff approval={approval} />}
          <SaveAnswer draft={draft} threadId={threadId} />
        </section>
      );
    }
    case "discarded":
      return <Notice>{t("inbox.discarded.text")}</Notice>;
  }
}
