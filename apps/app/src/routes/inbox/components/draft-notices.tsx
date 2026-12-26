/** What the composer says above a draft: what failed, what stopped it, and what an agent was asked. */
import { Notice, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import type { Draft } from "../queries.ts";
import { checkKey } from "./labels.ts";
import { iw } from "./messages.ts";

/** A change an agent was asked for and has not made yet (CR-186). */
export function Rewriting({ rewriting }: Pick<Draft, "rewriting">) {
  if (rewriting === null) return null;
  return (
    <Notice
      tone="agent"
      title={iw("inbox.rewriting.title")}
      actions={
        <TextLink asChild standalone>
          <Link to={APP_ROUTES.tasks} search={{ group: "waiting", task: rewriting.taskId }}>
            {iw("inbox.rewriting.task")}
          </Link>
        </TextLink>
      }
    >
      {iw("inbox.rewriting.text", { instruction: rewriting.instruction })}
    </Notice>
  );
}

/** Why this draft waits for more than an approval. */
export function StateNotice({ draft }: { draft: Draft }) {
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
  if (draft.nudge && draft.status === "needs_approval")
    return <Notice title={iw("inbox.nudge.title")}>{iw("inbox.nudge.text")}</Notice>;
  return null;
}
