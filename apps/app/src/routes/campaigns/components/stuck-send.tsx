/**
 * Needs a look (T-053 step 7, CR-049): a message left sending longer than
 * SEND_STUCK_MINUTES (the app or a mail host stopped between handing it
 * over and hearing back). It is never sent again by itself; the person
 * checks the mailbox's Sent folder and marks it sent or failed. Each names
 * its recipient and mailbox and what follows either answer (CR-226). Shown
 * on a thread, a draft or an enrolment, found by thread or idempotency keys.
 */
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { Button, Notice, toast } from "@ce/ui";
import type { Schemas } from "@ce/client";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../lib/access.ts";
import { lw } from "./messages.ts";
import { useSettleStuck, useStuckSends } from "../queries.ts";

type Outcome = "sent" | "failed";

function StuckNotice({ message }: { message: Schemas.StuckSend }) {
  const settle = useSettleStuck();
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const mark = (outcome: Outcome) => {
    settle.mutate(
      { path: { id: message.id }, body: { outcome } },
      {
        onSuccess: () =>
          toast(
            lw(outcome === "sent" ? "campaigns.stuck.markedSent" : "campaigns.stuck.markedFailed"),
          ),
      },
    );
  };
  const pressed = settle.isPending ? settle.variables.body.outcome : null;
  return (
    <Notice
      tone="caution"
      role="status"
      title={lw("campaigns.stuck.title")}
      actions={
        may ? (
          <>
            <Button
              size="sm"
              busy={pressed === "sent"}
              disabled={settle.isPending}
              onClick={() => {
                mark("sent");
              }}
            >
              {lw("campaigns.stuck.markSent")}
            </Button>
            <Button
              size="sm"
              variant="quiet"
              busy={pressed === "failed"}
              disabled={settle.isPending}
              onClick={() => {
                mark("failed");
              }}
            >
              {lw("campaigns.stuck.markFailed")}
            </Button>
          </>
        ) : undefined
      }
    >
      <p>
        {lw(message.mailboxAddress === null ? "campaigns.stuck.toOnly" : "campaigns.stuck.which", {
          to: message.to.join(", "),
          mailbox: message.mailboxAddress ?? "",
        })}
      </p>
      <p>{lw("campaigns.stuck.text")}</p>
      <p>
        {lw(
          !may
            ? "campaigns.stuck.forbidden"
            : message.purpose === "cold"
              ? "campaigns.stuck.choices"
              : "campaigns.stuck.choicesReply",
        )}
      </p>
      <ApiProblem area="campaigns" error={settle.error} />
    </Notice>
  );
}

export function StuckSends({ threadId, keys }: { threadId?: string; keys?: readonly string[] }) {
  const stuck = useStuckSends({
    ...(threadId === undefined ? {} : { threadId }),
    ...(keys === undefined ? {} : { keys: keys.join(",") }),
  });
  return (stuck.data?.items ?? []).map((message) => (
    <StuckNotice key={message.id} message={message} />
  ));
}
