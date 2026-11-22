/**
 * Needs a look (T-053 step 7, CR-049): a message left sending longer than
 * SEND_STUCK_MINUTES (the app or a mail host stopped between handing it
 * over and hearing back). It is never sent again by itself; the person
 * checks the mailbox's Sent folder and marks it sent or failed. Shown on a
 * thread, a draft or an enrolment, found by thread or idempotency keys.
 */
import { Button, Notice, toast } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import { useSettleStuck, useStuckSends } from "../queries.ts";

export function StuckSends({ threadId, keys }: { threadId?: string; keys?: readonly string[] }) {
  const stuck = useStuckSends({
    ...(threadId === undefined ? {} : { threadId }),
    ...(keys === undefined ? {} : { keys: keys.join(",") }),
  });
  const settle = useSettleStuck();
  const items = stuck.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <>
      {items.map((message) => (
        <Notice
          key={message.id}
          tone="caution"
          role="status"
          title={t("campaigns.stuck.title")}
          actions={
            <>
              <Button
                size="sm"
                disabled={settle.isPending}
                onClick={() => {
                  settle.mutate(
                    { path: { id: message.id }, body: { outcome: "sent" } },
                    { onSuccess: () => toast(t("campaigns.stuck.markedSent")) },
                  );
                }}
              >
                {t("campaigns.stuck.markSent")}
              </Button>
              <Button
                size="sm"
                variant="quiet"
                disabled={settle.isPending}
                onClick={() => {
                  settle.mutate(
                    { path: { id: message.id }, body: { outcome: "failed" } },
                    { onSuccess: () => toast(t("campaigns.stuck.markedFailed")) },
                  );
                }}
              >
                {t("campaigns.stuck.markFailed")}
              </Button>
            </>
          }
        >
          {t("campaigns.stuck.text")}
        </Notice>
      ))}
    </>
  );
}
