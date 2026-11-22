/**
 * An approved reply waiting out its undo window (AC-F030-2), then sending:
 * when it leaves, and Undo until then. The screen notices the moment the
 * window closes.
 */
import { Button, Notice } from "@ce/ui";
import { useEffect, useState } from "react";
import { t } from "../../../messages/index.ts";
import type { Draft } from "../queries.ts";
import { clockTime } from "./format.ts";
import { LetterText } from "./letter-text.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useDraftActions } from "./use-draft-actions.ts";

export function DraftHeld({ draft, from }: { draft: Draft; from: string | null }) {
  const { changes, undo } = useDraftActions(draft);
  const [now, setNow] = useState(() => Date.now());
  const sendAt = draft.approval?.sendAt ?? now;
  const open = draft.status === "approved" && draft.approval?.state === "pending" && now < sendAt;
  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => {
      setNow(Date.now());
    }, sendAt - Date.now());
    return () => {
      clearTimeout(timer);
    };
  }, [open, sendAt]);
  const values = { time: clockTime(sendAt), from: from ?? "" };
  return (
    <section className="ce-inbox__composer" aria-label={t("inbox.composer.label")}>
      <Notice
        tone="agent"
        title={t(open ? "inbox.held.title" : "inbox.sending.title")}
        actions={
          open && draft.canApprove ? (
            <Button disabled={changes.undo.isPending} onClick={undo}>
              {t("inbox.composer.undo")}
            </Button>
          ) : undefined
        }
      >
        {open
          ? t(from === null ? "inbox.held.text" : "inbox.held.textFrom", values)
          : t("inbox.sending.text")}
      </Notice>
      <ApiProblem area="inbox" error={changes.undo.error} />
      <LetterText text={draft.body ?? ""} />
    </section>
  );
}
