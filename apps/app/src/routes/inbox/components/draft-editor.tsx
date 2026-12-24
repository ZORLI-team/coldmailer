/**
 * The composer with a draft to review (F-030, design/screens/Main.dc.html's
 * reply form): the agent's text in the Letter family, editable; Approve and
 * send (an edit is saved as a new version first); Save edit; Make it
 * shorter or a rewrite on your instruction; Discard. A draft that failed
 * its checks says which and waits for your version. Only those who may
 * approve it (AC-F030-1) can act on it. Below 1200 px (T-094, CR-114;
 * boards TabletInbox and MobileThread) the buttons are Approve and send,
 * Save edit and one "More actions" menu, in a bar that sticks to the bottom
 * of a phone above its tab bar. Approving stays a person's click.
 */
import { DRAFT_BODY_MAX_CHARACTERS, DRAFT_INSTRUCTION_MAX_CHARACTERS } from "@ce/core/constants";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  LetterTextarea,
  Notice,
  toast,
} from "@ce/ui";
import { useId, useState, type SyntheticEvent } from "react";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { UnsavedGuard } from "../../../components/unsaved/unsaved-guard.tsx";
import { useViewport } from "../../../components/layout/viewport.ts";
import type { Draft, InboxMessage } from "../queries.ts";
import { DraftSources } from "./draft-sources.tsx";
import { DraftVersions } from "./draft-versions.tsx";
import { checkKey } from "./labels.ts";
import { iw } from "./messages.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { TextDialog } from "./text-dialog.tsx";
import { useDraftActions } from "./use-draft-actions.ts";

export interface DraftEditorProps {
  draft: Draft;
  from: string | null;
  messages: readonly InboxMessage[];
}

function StateNotice({ draft }: { draft: Draft }) {
  if (draft.status === "needs_input")
    return (
      <Notice tone="caution" title={iw("inbox.input.title")}>
        {iw("inbox.input.text")}
        <ul className="ce-inbox__claims">
          {draft.failedChecks.map((check) => (
            <li key={check}>{iw(checkKey(check))}</li>
          ))}
        </ul>
      </Notice>
    );
  if (draft.statusReason === "send_blocked" || draft.statusReason === "send_failed")
    return (
      <Notice tone="caution" title={iw("inbox.notSent.title")}>
        {iw(
          draft.statusReason === "send_blocked" ? "inbox.notSent.blocked" : "inbox.notSent.failed",
        )}
      </Notice>
    );
  if (draft.holding)
    return <Notice title={iw("inbox.holding.title")}>{iw("inbox.holding.text")}</Notice>;
  return null;
}

export function DraftEditor({ draft, from, messages }: DraftEditorProps) {
  const { changes, approve } = useDraftActions(draft);
  const [text, setText] = useState(draft.body ?? "");
  const [rewriting, setRewriting] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const textId = useId();
  const formId = useId();
  const viewport = useViewport();
  const compact = viewport !== "desktop";
  const bar = viewport === "phone";
  const changed = text.trim() !== (draft.body ?? "").trim();
  const waiting = draft.status === "needs_approval";
  const allowed = draft.canApprove;
  const busy = [
    changes.saveToApprove,
    changes.approve,
    changes.edit,
    changes.rewrite,
    changes.discard,
  ].some((change) => change.isPending);
  const error =
    changes.saveToApprove.error ??
    changes.approve.error ??
    changes.edit.error ??
    changes.rewrite.error ??
    changes.discard.error;

  const saveEdit = () => {
    changes.edit.mutate(
      { path: { id: draft.id }, body: { version: draft.version, body: text.trim() } },
      { onSuccess: () => toast(iw("inbox.composer.saved")) },
    );
  };
  const rewrite = (instruction: string) => {
    changes.rewrite.mutate(
      { path: { id: draft.id }, body: { version: draft.version, instruction } },
      {
        onSuccess: () => {
          setRewriting(false);
          toast(iw("inbox.composer.rewritten"));
        },
      },
    );
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    // Only this form's own submit approves or saves: a dialog's form rendered
    // inside it must never count as pressing Approve (CR-139).
    if (event.target !== event.currentTarget) return;
    if (!allowed || busy || text.trim() === "") return;
    if (!waiting) {
      saveEdit();
      return;
    }
    // A failure is shown from the change's own error, under the buttons.
    approve(changed ? text.trim() : null).catch(() => undefined);
  };

  // On a phone the actions sit after the form (tied to it by its id), so they
  // stick to the bottom for the whole thread, not only once the form shows.
  const actions = (
    <div
      className={bar ? "ce-inbox__actions ce-inbox__actions--bar" : "ce-inbox__actions"}
      role={compact ? "group" : undefined}
      aria-label={compact ? iw("actions.bar") : undefined}
    >
      <Button
        busy={busy}
        type="submit"
        form={formId}
        variant="primary"
        disabled={!allowed || busy || text.trim() === ""}
      >
        {iw(waiting ? "inbox.composer.approve" : "inbox.composer.useMine")}
      </Button>
      {waiting ? (
        <Button disabled={!allowed || busy || !changed} onClick={saveEdit}>
          {iw("inbox.composer.save")}
        </Button>
      ) : null}
      {compact ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              className="ce-inbox__icon-btn"
              aria-label={iw("actions.more")}
              disabled={!allowed || busy}
            >
              <Icon name="moreActions" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => {
                rewrite(iw("inbox.composer.shorterInstruction"));
              }}
            >
              {iw("inbox.composer.shorter")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                setRewriting(true);
              }}
            >
              {iw("inbox.composer.rewrite")}
            </DropdownMenuItem>
            <DropdownMenuItem
              danger
              onSelect={() => {
                setDiscarding(true);
              }}
            >
              {iw("inbox.composer.discard")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <>
          <Button
            disabled={!allowed || busy}
            onClick={() => {
              rewrite(iw("inbox.composer.shorterInstruction"));
            }}
          >
            {iw("inbox.composer.shorter")}
          </Button>
          <Button
            disabled={!allowed || busy}
            onClick={() => {
              setRewriting(true);
            }}
          >
            {iw("inbox.composer.rewrite")}
          </Button>
          <Button
            variant="quiet"
            disabled={!allowed || busy}
            onClick={() => {
              setDiscarding(true);
            }}
          >
            {iw("inbox.composer.discard")}
          </Button>
        </>
      )}
    </div>
  );

  return (
    <>
      <form
        id={formId}
        className="ce-inbox__composer"
        aria-label={iw("inbox.composer.label")}
        onSubmit={submit}
      >
        <UnsavedGuard dirty={changed && !busy} />
        <div className="ce-inbox__composer-head">
          {from === null ? null : <span>{iw("inbox.composer.from", { address: from })}</span>}
          <span className="ui-small ce-inbox__muted">
            {iw("inbox.composer.version", { version: draft.version })}
          </span>
        </div>
        <StateNotice draft={draft} />
        {allowed ? null : <Notice>{iw("inbox.composer.notAllowed")}</Notice>}
        <label htmlFor={textId} className="sr-only">
          {iw("inbox.composer.text")}
        </label>
        <LetterTextarea
          id={textId}
          rows={10}
          value={text}
          readOnly={!allowed}
          maxLength={DRAFT_BODY_MAX_CHARACTERS}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        {bar ? null : actions}
        <ApiProblem area="inbox" error={error} />
        <DraftSources draft={draft} messages={messages} />
        <DraftVersions draftId={draft.id} />
        <TextDialog
          open={rewriting}
          onOpenChange={setRewriting}
          title={iw("inbox.rewrite.title")}
          // CR-139: a rewrite replaces the text, so edits not saved yet are said to go.
          text={iw(changed ? "inbox.rewrite.textEdited" : "inbox.rewrite.text")}
          label={iw("inbox.rewrite.label")}
          submitLabel={iw("inbox.rewrite.action")}
          multiline
          maxLength={DRAFT_INSTRUCTION_MAX_CHARACTERS}
          busy={changes.rewrite.isPending}
          onSubmit={rewrite}
        />
        <ConfirmDialog
          open={discarding}
          onOpenChange={setDiscarding}
          title={iw("inbox.discard.title")}
          text={iw("inbox.discard.text")}
          confirmLabel={iw("inbox.discard.action")}
          caution
          busy={changes.discard.isPending}
          onConfirm={() => {
            changes.discard.mutate(
              { path: { id: draft.id }, body: { version: draft.version } },
              {
                onSettled: () => {
                  setDiscarding(false);
                },
                onSuccess: () => toast(iw("inbox.composer.discarded")),
              },
            );
          }}
        />
      </form>
      {bar ? actions : null}
    </>
  );
}
