/**
 * The composer with a draft to review (F-030, design/screens/Main.dc.html's
 * reply form): the agent's text in the Letter family, editable; Approve and
 * send (an edit is saved as a new version first); Save edit; Make it
 * shorter or a rewrite on your instruction; Discard. A draft that failed
 * its checks says which and waits for your version. Only those who may
 * approve it (AC-F030-1) can act on it.
 */
import { DRAFT_BODY_MAX_CHARACTERS, DRAFT_INSTRUCTION_MAX_CHARACTERS } from "@ce/core/constants";
import { Button, LetterTextarea, Notice, toast } from "@ce/ui";
import { useId, useState, type SyntheticEvent } from "react";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { t } from "../../../messages/index.ts";
import type { Draft, InboxMessage } from "../queries.ts";
import { DraftSources } from "./draft-sources.tsx";
import { checkKey } from "./labels.ts";
import { Problem } from "./problem.tsx";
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
      <Notice tone="caution" title={t("inbox.input.title")}>
        {t("inbox.input.text")}
        <ul className="ce-inbox__claims">
          {draft.failedChecks.map((check) => (
            <li key={check}>{t(checkKey(check))}</li>
          ))}
        </ul>
      </Notice>
    );
  if (draft.statusReason === "send_blocked" || draft.statusReason === "send_failed")
    return (
      <Notice tone="caution" title={t("inbox.notSent.title")}>
        {t(
          draft.statusReason === "send_blocked" ? "inbox.notSent.blocked" : "inbox.notSent.failed",
        )}
      </Notice>
    );
  return null;
}

export function DraftEditor({ draft, from, messages }: DraftEditorProps) {
  const { changes, approve } = useDraftActions(draft);
  const [text, setText] = useState(draft.body ?? "");
  const [rewriting, setRewriting] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const textId = useId();
  const changed = text.trim() !== (draft.body ?? "").trim();
  const waiting = draft.status === "needs_approval";
  const allowed = draft.canApprove;
  const busy = [changes.approve, changes.edit, changes.rewrite, changes.discard].some(
    (change) => change.isPending,
  );
  const error =
    changes.approve.error ?? changes.edit.error ?? changes.rewrite.error ?? changes.discard.error;

  const saveEdit = () => {
    changes.edit.mutate(
      { path: { id: draft.id }, body: { version: draft.version, body: text.trim() } },
      { onSuccess: () => toast(t("inbox.composer.saved")) },
    );
  };
  const rewrite = (instruction: string) => {
    changes.rewrite.mutate(
      { path: { id: draft.id }, body: { version: draft.version, instruction } },
      {
        onSuccess: () => {
          setRewriting(false);
          toast(t("inbox.composer.rewritten"));
        },
      },
    );
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!allowed || busy || text.trim() === "") return;
    if (!waiting) {
      saveEdit();
      return;
    }
    // A failure is shown from the change's own error, under the buttons.
    approve(changed ? text.trim() : null).catch(() => undefined);
  };

  return (
    <form className="ce-inbox__composer" aria-label={t("inbox.composer.label")} onSubmit={submit}>
      <div className="ce-inbox__composer-head">
        {from === null ? null : <span>{t("inbox.composer.from", { address: from })}</span>}
        <span className="ui-small ce-inbox__muted">
          {t("inbox.composer.version", { version: draft.version })}
        </span>
      </div>
      <StateNotice draft={draft} />
      {allowed ? null : <Notice>{t("inbox.composer.notAllowed")}</Notice>}
      <label htmlFor={textId} className="sr-only">
        {t("inbox.composer.text")}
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
      <div className="ce-inbox__actions">
        <Button type="submit" variant="primary" disabled={!allowed || busy || text.trim() === ""}>
          {t(waiting ? "inbox.composer.approve" : "inbox.composer.useMine")}
        </Button>
        {waiting ? (
          <Button disabled={!allowed || busy || !changed} onClick={saveEdit}>
            {t("inbox.composer.save")}
          </Button>
        ) : null}
        <Button
          disabled={!allowed || busy}
          onClick={() => {
            rewrite(t("inbox.composer.shorterInstruction"));
          }}
        >
          {t("inbox.composer.shorter")}
        </Button>
        <Button
          disabled={!allowed || busy}
          onClick={() => {
            setRewriting(true);
          }}
        >
          {t("inbox.composer.rewrite")}
        </Button>
        <Button
          variant="quiet"
          disabled={!allowed || busy}
          onClick={() => {
            setDiscarding(true);
          }}
        >
          {t("inbox.composer.discard")}
        </Button>
      </div>
      <Problem error={error} />
      <DraftSources draft={draft} messages={messages} />
      <TextDialog
        open={rewriting}
        onOpenChange={setRewriting}
        title={t("inbox.rewrite.title")}
        text={t("inbox.rewrite.text")}
        label={t("inbox.rewrite.label")}
        submitLabel={t("inbox.rewrite.action")}
        multiline
        maxLength={DRAFT_INSTRUCTION_MAX_CHARACTERS}
        busy={changes.rewrite.isPending}
        onSubmit={rewrite}
      />
      <ConfirmDialog
        open={discarding}
        onOpenChange={setDiscarding}
        title={t("inbox.discard.title")}
        text={t("inbox.discard.text")}
        confirmLabel={t("inbox.discard.action")}
        caution
        busy={changes.discard.isPending}
        onConfirm={() => {
          changes.discard.mutate(
            { path: { id: draft.id }, body: { version: draft.version } },
            {
              onSettled: () => {
                setDiscarding(false);
              },
              onSuccess: () => toast(t("inbox.composer.discarded")),
            },
          );
        }}
      />
    </form>
  );
}
