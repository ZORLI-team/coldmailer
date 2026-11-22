/**
 * Picks or corrects the newest reply's label (F-027's person override): the
 * choice is saved for evaluation and its actions run as if triage chose it.
 * Bounces are found by rules only, so they are not offered.
 */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, toast } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import { useIntentPick, type Triage } from "../queries.ts";
import { intentKey, isIntent, PICKABLE_INTENTS } from "./labels.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export function IntentPicker({ threadId, triage }: { threadId: string; triage: Triage }) {
  const pick = useIntentPick();
  const current = isIntent(triage.intent) && triage.status === "completed" ? triage.intent : "";
  return (
    <div className="ce-inbox__picker">
      <Select
        value={current}
        disabled={pick.isPending}
        onValueChange={(value) => {
          const intent = PICKABLE_INTENTS.find((each) => each === value);
          if (intent === undefined) return;
          pick.mutate(
            { path: { id: threadId }, body: { intent } },
            { onSuccess: () => toast(t("inbox.picker.done", { label: t(intentKey(intent)) })) },
          );
        }}
      >
        <SelectTrigger aria-label={t("inbox.picker.label")}>
          <SelectValue placeholder={t("inbox.picker.placeholder")} />
        </SelectTrigger>
        <SelectContent>
          {PICKABLE_INTENTS.map((intent) => (
            <SelectItem key={intent} value={intent}>
              {t(intentKey(intent))}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <ApiProblem area="inbox" error={pick.error} />
    </div>
  );
}
