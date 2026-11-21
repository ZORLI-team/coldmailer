/** Which campaign (or every one) and which period the results cover. */
import { RESULTS_PERIOD_DAYS_DEFAULT, RESULTS_PERIOD_DAYS_MAX } from "@ce/core/constants";
import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import { useCampaignChoices, type Period } from "../queries.ts";

const EVERY_CAMPAIGN = "all";
export const PERIODS = [RESULTS_PERIOD_DAYS_DEFAULT, RESULTS_PERIOD_DAYS_MAX] as const;

export function Filters({
  period,
  onChange,
}: {
  period: Period;
  onChange: (next: Period) => void;
}) {
  const campaigns = useCampaignChoices();
  const days = period.days ?? RESULTS_PERIOD_DAYS_DEFAULT;
  return (
    <div className="ce-results__filters">
      <Field label={t("results.filter.campaign")} className="ce-results__filter">
        {(wiring) => (
          <Select
            value={period.campaign ?? EVERY_CAMPAIGN}
            onValueChange={(picked) => {
              onChange({ ...period, campaign: picked === EVERY_CAMPAIGN ? undefined : picked });
            }}
          >
            <SelectTrigger {...wiring}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={EVERY_CAMPAIGN}>{t("results.filter.everyCampaign")}</SelectItem>
              {(campaigns.data?.items ?? []).map((campaign) => (
                <SelectItem key={campaign.id} value={campaign.id}>
                  {campaign.name}
                </SelectItem>
              ))}
              {period.campaign === undefined ||
              campaigns.data?.items.some((campaign) => campaign.id === period.campaign) ===
                true ? null : (
                <SelectItem value={period.campaign}>{t("results.filter.oneCampaign")}</SelectItem>
              )}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("results.filter.period")} className="ce-results__filter">
        {(wiring) => (
          <Select
            value={String(days)}
            onValueChange={(picked) => {
              const chosen = Number(picked);
              onChange({
                ...period,
                days: chosen === RESULTS_PERIOD_DAYS_DEFAULT ? undefined : chosen,
              });
            }}
          >
            <SelectTrigger {...wiring}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODS.map((each) => (
                <SelectItem key={each} value={String(each)}>
                  {t("results.filter.lastDays", { days: each })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
    </div>
  );
}
