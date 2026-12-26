/**
 * The draft being edited, and what to do when a newer version of it arrives
 * (CR-225): a teammate saved it, or an agent wrote it again. With nothing
 * typed the newer one is shown. With changes not saved the editor stays, and
 * a notice asks which text to go on with.
 */
import { Button, Notice } from "@ce/ui";
import { useState } from "react";
import type { Draft } from "../queries.ts";
import { DraftEditor, type DraftEditorProps } from "./draft-editor.tsx";
import { iw } from "./messages.ts";

const bodyOf = (draft: Draft) => (draft.body ?? "").trim();

export function DraftWriting({
  newest,
  ...rest
}: { newest: Draft } & Pick<DraftEditorProps, "from" | "messages">) {
  /** The version the person writes on. */
  const [base, setBase] = useState(newest);
  const [typed, setTyped] = useState<string | null>(null);
  /** A rewrite they asked for replaces what they typed, as its dialog says. */
  const [replaced, setReplaced] = useState(false);
  const newer = newest.version !== base.version;
  const mine = typed !== null && typed.trim() !== bodyOf(base);
  const asks = newer && mine && !replaced && typed.trim() !== bodyOf(newest);
  if (!asks && base !== newest) {
    setBase(newest);
    if (newer) {
      setTyped(null);
      setReplaced(false);
    }
  }
  const draft = asks ? base : newest;
  return (
    <>
      {asks ? (
        <Notice
          tone="caution"
          role="alert"
          title={iw("inbox.newer.title")}
          actions={
            <>
              <Button
                onClick={() => {
                  setTyped(null);
                }}
              >
                {iw("inbox.newer.use")}
              </Button>
              <Button
                onClick={() => {
                  setBase(newest);
                }}
              >
                {iw("inbox.newer.keep")}
              </Button>
            </>
          }
        >
          {iw("inbox.newer.text")}
        </Notice>
      ) : null}
      <DraftEditor
        key={draft.version}
        draft={draft}
        text={typed ?? draft.body ?? ""}
        onText={setTyped}
        onRewrite={() => {
          setReplaced(true);
        }}
        {...rest}
      />
    </>
  );
}
