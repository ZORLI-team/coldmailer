/**
 * Reject with a reason from the fixed list (AC-F041-1), as the design's
 * "Reject: not a fit" picker: choosing a reason rejects the contact.
 */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, toast } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Decisions, ReviewItem } from "../queries.ts";
import { REASON_KEYS, REJECT_REASONS } from "./labels.ts";

export function RejectPicker({ item, reject }: { item: ReviewItem; reject: Decisions["reject"] }) {
  return (
    <Select
      value=""
      disabled={reject.isPending}
      onValueChange={(value) => {
        const reason = REJECT_REASONS.find((each) => each === value);
        if (reason === undefined) return;
        reject.mutate(
          { path: { contactId: item.contactId }, body: { runId: item.runId, reason } },
          { onSuccess: () => toast(t("review.reject.done", { company: item.company.name })) },
        );
      }}
    >
      <SelectTrigger aria-label={t("review.reject.label")} className="ce-review__reject">
        <SelectValue placeholder={t("review.reject.placeholder")} />
      </SelectTrigger>
      <SelectContent>
        {REJECT_REASONS.map((reason) => (
          <SelectItem key={reason} value={reason}>
            {t(REASON_KEYS[reason])}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
