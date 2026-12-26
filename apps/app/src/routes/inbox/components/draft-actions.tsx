/**
 * The buttons of a reply draft (F-030): approve it, and while another reply
 * waits go on to that one or close (CR-237); save the edit; ask an agent for
 * a shorter one or for changes; discard. Below 1200 px all but the first two
 * are in one "More actions" menu, on a phone in a bar at the bottom (CR-114).
 */
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
} from "@ce/ui";
import { useViewport } from "../../../components/layout/viewport.ts";
import { iw } from "./messages.ts";

export interface DraftActionsProps {
  /** The form whose submit approves the draft, or saves the person's version. */
  formId: string;
  /** Passed its checks and waits for approval. */
  waiting: boolean;
  /** Another reply in the list waits for a person. */
  hasNext: boolean;
  rewritable: boolean;
  changed: boolean;
  ready: boolean;
  busy: boolean;
  allowed: boolean;
  onApproveClose: () => void;
  onSave: () => void;
  onShorter: () => void;
  onRewrite: () => void;
  onDiscard: () => void;
}

export function DraftActions(props: DraftActionsProps) {
  const { formId, waiting, hasNext, rewritable, changed, ready, busy, allowed } = props;
  const viewport = useViewport();
  const compact = viewport !== "desktop";
  const bar = viewport === "phone";
  const off = !allowed || busy;
  // With nothing else to approve, the reply stays open and says when it leaves.
  const offersClose = waiting && hasNext;
  const approve = hasNext ? "inbox.composer.approveNext" : "inbox.composer.approve";
  return (
    <div
      className={bar ? "ce-inbox__actions ce-inbox__actions--bar" : "ce-inbox__actions"}
      role={compact ? "group" : undefined}
      aria-label={compact ? iw("actions.bar") : undefined}
    >
      <Button busy={busy} type="submit" form={formId} variant="primary" disabled={!ready}>
        {iw(waiting ? approve : "inbox.composer.useMine")}
      </Button>
      {offersClose && !compact ? (
        <Button disabled={!ready} onClick={props.onApproveClose}>
          {iw("inbox.composer.approveClose")}
        </Button>
      ) : null}
      {waiting ? (
        <Button disabled={off || !changed} onClick={props.onSave}>
          {iw("inbox.composer.save")}
        </Button>
      ) : null}
      {compact ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="ce-inbox__icon-btn" aria-label={iw("actions.more")} disabled={off}>
              <Icon name="moreActions" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {offersClose ? (
              <DropdownMenuItem disabled={!ready} onSelect={props.onApproveClose}>
                {iw("inbox.composer.approveClose")}
              </DropdownMenuItem>
            ) : null}
            {rewritable ? (
              <>
                <DropdownMenuItem onSelect={props.onShorter}>
                  {iw("inbox.composer.shorter")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={props.onRewrite}>
                  {iw("inbox.composer.rewrite")}
                </DropdownMenuItem>
              </>
            ) : null}
            <DropdownMenuItem danger onSelect={props.onDiscard}>
              {iw("inbox.composer.discard")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <>
          {rewritable ? (
            <>
              <Button disabled={off} onClick={props.onShorter}>
                {iw("inbox.composer.shorter")}
              </Button>
              <Button disabled={off} onClick={props.onRewrite}>
                {iw("inbox.composer.rewrite")}
              </Button>
            </>
          ) : null}
          <Button variant="quiet" disabled={off} onClick={props.onDiscard}>
            {iw("inbox.composer.discard")}
          </Button>
        </>
      )}
    </div>
  );
}
