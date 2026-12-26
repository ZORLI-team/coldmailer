/**
 * The composer with a draft to review (F-030, design/screens/Main.dc.html's
 * reply form): the agent's text in the Letter family, editable; Approve and
 * send (an edit is saved as a new version first); Save edit; asking an
 * agent for a shorter one or for changes (CR-186); Discard. A draft that failed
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
import { Rewriting, StateNotice } from "./draft-notices.tsx";
import { DraftSources } from "./draft-sources.tsx";
import { DraftVersions } from "./draft-versions.tsx";
import { iw } from "./messages.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { TextDialog } from "./text-dialog.tsx";
import { useDraftActions } from "./use-draft-actions.ts";

export interface DraftEditorProps {
  draft: Draft;
  /** What is in the box, kept above so that a newer version does not take it away (CR-225). */
  text: string;
  onText: (text: string) => void;
  /** A rewrite was asked for, so its version replaces what is in the box. */
  onRewrite: () => void;
  from: string | null;
  messages: readonly InboxMessage[];
}

export function DraftEditor(props: DraftEditorProps) {
  const { draft, text, onText, onRewrite, from, messages } = props;
  const { changes, approve } = useDraftActions(draft);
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
  // The holding reply is the workspace's own words, changed in its settings.
  const rewritable = !draft.holding;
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
    // Promises, not callbacks of `mutate`: the new version replaces this editor first (CR-225).
    changes.edit
      .mutateAsync({ path: { id: draft.id }, body: { version: draft.version, body: text.trim() } })
      .then(
        () => toast(iw("inbox.composer.saved")),
        () => undefined,
      );
  };
  const rewrite = (instruction: string) => {
    changes.rewrite
      .mutateAsync({ path: { id: draft.id }, body: { version: draft.version, instruction } })
      .then(
        () => {
          onRewrite();
          setRewriting(false);
          toast(iw("inbox.composer.rewritten"));
        },
        () => undefined,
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
            {rewritable ? (
              <>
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
              </>
            ) : null}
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
          {rewritable ? (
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
            </>
          ) : null}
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
        <Rewriting rewriting={draft.rewriting} />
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
            onText(event.target.value);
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
            changes.discard
              .mutateAsync({ path: { id: draft.id }, body: { version: draft.version } })
              .then(
                () => toast(iw("inbox.composer.discarded")),
                () => undefined,
              )
              .finally(() => {
                setDiscarding(false);
              });
          }}
        />
      </form>
      {bar ? actions : null}
    </>
  );
}
