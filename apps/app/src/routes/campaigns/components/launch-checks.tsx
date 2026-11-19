/**
 * A campaign's launch checks (AC-F042-1): ready, or each check that fails
 * in words (which mailbox, which slots), so the person knows what to fix.
 */
import { Notice } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Campaign } from "../queries.ts";
import { PROBLEM } from "./labels.ts";

export function LaunchChecks({
  campaign,
  addressOf,
}: {
  campaign: Campaign;
  addressOf: (mailboxId: string) => string;
}) {
  const failing = campaign.checks.filter((check) => !check.ok);
  if (failing.length === 0)
    return (
      <Notice title={t("campaigns.checks.readyTitle")}>
        {campaign.status === "draft"
          ? t("campaigns.checks.readyText")
          : t("campaigns.checks.runningText")}
      </Notice>
    );
  return (
    <Notice tone="caution" title={t("campaigns.checks.failingTitle")}>
      <ul className="ce-sequence__list">
        {failing.map((check, index) => (
          <li key={`${check.key}-${String(index)}`}>
            {t(check.problem === null ? "campaigns.check.unknown" : PROBLEM[check.problem], {
              mailbox: check.mailboxId === null ? "" : addressOf(check.mailboxId),
              slots: check.slots.join(", "),
            })}
          </li>
        ))}
      </ul>
    </Notice>
  );
}
