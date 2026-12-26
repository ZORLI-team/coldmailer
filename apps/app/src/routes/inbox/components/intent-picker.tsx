/**
 * Picks or corrects the newest reply's label (F-027's person override): the
 * choice is saved for evaluation and its actions run as if triage chose it.
 * Bounces are found by rules only, so they are not offered.
 */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, toast } from "@ce/ui";
import { useState } from "react";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { THREADS_LABEL } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { iw } from "./messages.ts";
import { useIntentPick, type Triage } from "../queries.ts";
import { intentKey, isIntent, PICKABLE_INTENTS } from "./labels.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export type Pickable = (typeof PICKABLE_INTENTS)[number];

/** Labels whose actions cannot be taken back: they ask first (CR-139). */
export const FINAL: ReadonlySet<Pickable> = new Set([
  "not_interested",
  "wrong_person",
  "unsubscribe",
]);

export function IntentPicker({ threadId, triage }: { threadId: string; triage: Triage }) {
  const pick = useIntentPick();
  const mayPick = useHolds(THREADS_LABEL) !== false;
  const [asking, setAsking] = useState<Pickable | null>(null);
  const current = isIntent(triage.intent) && triage.status === "completed" ? triage.intent : "";
  const apply = (intent: Pickable) => {
    pick.mutate(
      { path: { id: threadId }, body: { intent } },
      {
        onSuccess: () => toast(iw("inbox.picker.done", { label: iw(intentKey(intent)) })),
        onSettled: () => {
          setAsking(null);
        },
      },
    );
  };
  return (
    <div className="ce-inbox__picker">
      <Select
        value={current}
        disabled={pick.isPending || !mayPick}
        onValueChange={(value) => {
          const intent = PICKABLE_INTENTS.find((each) => each === value);
          if (intent === undefined) return;
          if (FINAL.has(intent)) setAsking(intent);
          else apply(intent);
        }}
      >
        <SelectTrigger aria-label={iw("inbox.picker.label")}>
          <SelectValue placeholder={iw("inbox.picker.placeholder")} />
        </SelectTrigger>
        <SelectContent>
          {PICKABLE_INTENTS.map((intent) => (
            <SelectItem key={intent} value={intent}>
              {iw(intentKey(intent))}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <ApiProblem area="inbox" error={pick.error} />
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        title={iw("inbox.picker.confirmTitle", {
          label: asking === null ? "" : iw(intentKey(asking)),
        })}
        text={iw(
          asking === "unsubscribe" ? "inbox.picker.confirmUnsubscribe" : "inbox.picker.confirmStop",
        )}
        confirmLabel={iw("inbox.picker.confirm")}
        caution
        busy={pick.isPending}
        onConfirm={() => {
          if (asking !== null) apply(asking);
        }}
      />
    </div>
  );
}
