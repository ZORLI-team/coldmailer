/**
 * A campaign's sending rules (design/screens/Sequence.dc.html, Sending
 * rules): which mailboxes it sends from (its pool; each new enrolment takes
 * the least busy one that can send), the first email's subject lines tested
 * against each other (A/B; their slots read as chips and are added from a
 * menu, CR-123 UI-13), and the footer every email ends with (postal
 * address and opt-out line; needed to launch, AC-F042-1), and its last day,
 * when it has one (CR-260). Saved together;
 * an archived campaign's rules are read only (T-080).
 */
import { CAMPAIGN_SUBJECTS_MAX } from "@ce/core/constants";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { Button, Field, Input, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { CampaignFooterFields, useCampaignFooter } from "./campaign-footer.tsx";
import { lw } from "./messages.ts";
import { SlotPicker } from "../../sequences/components/slot-picker.tsx";
import { SlotText } from "../../sequences/components/slot-text.tsx";
import { slotsOf, withSlot } from "../../sequences/components/slots.ts";
import type { Campaign, CampaignChanges } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { RoleLock } from "../../../components/role-lock.tsx";
import { UnsavedGuard } from "../../../components/unsaved/unsaved-guard.tsx";
import { t } from "../../../messages/index.ts";
import { PoolField, type PoolFieldProps } from "./pool-field.tsx";

export interface CampaignRulesProps {
  campaign: Campaign;
  mailboxes: PoolFieldProps["mailboxes"];
  update: CampaignChanges["update"];
}

const SUBJECT_KEYS = ["a", "b"] as const;

/** What the form edits, so it starts again only when these change and not when the campaign pauses (CR-226). */
export function rulesKey({ id, mailboxIds, subjects, footer, endsOn }: Campaign): string {
  return JSON.stringify([id, mailboxIds, subjects, footer, endsOn]);
}

export function CampaignRules({ campaign, mailboxes, update }: CampaignRulesProps) {
  const archived = campaign.status === "archived";
  const [pool, setPool] = useState<string[]>(campaign.mailboxIds);
  const [saved] = useState<string[]>(() =>
    Array.from({ length: CAMPAIGN_SUBJECTS_MAX }, (_, index) => campaign.subjects[index] ?? ""),
  );
  const [subjects, setSubjects] = useState(saved);
  const footer = useCampaignFooter(campaign.footer);
  const [endsOn, setEndsOn] = useState(campaign.endsOn ?? "");
  const dirty =
    footer.changed ||
    endsOn !== (campaign.endsOn ?? "") ||
    subjects.some((subject, index) => subject !== saved[index]) ||
    pool.length !== campaign.mailboxIds.length ||
    pool.some((id) => !campaign.mailboxIds.includes(id));

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    // Half a footer is not saved as none: it says which line is missing (CR-226).
    footer.setShowMissing(!footer.ready);
    if (!footer.ready) return;
    update.mutate(
      {
        path: { id: campaign.id },
        body: {
          mailboxIds: pool,
          subjects: subjects.map((each) => each.trim()).filter((each) => each !== ""),
          footer: footer.value,
          endsOn: endsOn === "" ? null : endsOn,
        },
      },
      { onSuccess: () => toast(lw("campaigns.rules.saved")) },
    );
  };

  return (
    <form
      id="campaign-rules"
      className="ce-sequence__rules"
      aria-label={lw("campaigns.rules.heading")}
      onSubmit={submit}
    >
      <UnsavedGuard dirty={dirty && !update.isPending} />
      <h2 className="ui-title">{lw("campaigns.rules.heading")}</h2>
      <RoleLock permission={CAMPAIGNS_LAUNCH} text={t("campaigns.forbidden")}>
        <PoolField
          mailboxes={mailboxes}
          pool={pool}
          saved={campaign.mailboxIds}
          disabled={archived}
          onChange={setPool}
        />
        {SUBJECT_KEYS.map((key, index) => {
          const subject = subjects[index] ?? "";
          const set = (value: string) => {
            setSubjects((current) => current.map((each, at) => (at === index ? value : each)));
          };
          return (
            <div key={key} className="ce-sequence__subject">
              <Field
                label={lw(key === "a" ? "campaigns.rules.subjectA" : "campaigns.rules.subjectB")}
                hint={index === 0 ? lw("campaigns.rules.subjectHint") : undefined}
              >
                <Input
                  disabled={archived}
                  value={subject}
                  onChange={(event) => {
                    set(event.target.value);
                  }}
                />
              </Field>
              {slotsOf(subject).length === 0 ? null : (
                <p className="ui-small ce-sequence__slots">
                  <span>{lw("sequences.slot.reads")}</span>
                  <span>
                    <SlotText text={subject} />
                  </span>
                </p>
              )}
              {archived ? null : (
                <SlotPicker
                  field={lw("sequences.slot.toCampaignSubject", { key: key.toUpperCase() })}
                  onPick={(token) => {
                    set(withSlot(subject, token));
                  }}
                />
              )}
            </div>
          );
        })}
        <CampaignFooterFields choice={footer} disabled={archived} />
        <Field label={lw("campaigns.rules.endsOn")} hint={lw("campaigns.rules.endsOnHint")}>
          <Input
            type="date"
            disabled={archived}
            value={endsOn}
            onChange={(event) => {
              setEndsOn(event.target.value);
            }}
          />
        </Field>
        <ApiProblem area="campaigns" error={update.error} />
        {archived ? (
          <span className="ui-small">{lw("campaigns.rules.archived")}</span>
        ) : (
          <div>
            <Button busy={update.isPending} type="submit" disabled={update.isPending}>
              {lw("campaigns.rules.save")}
            </Button>
          </div>
        )}
      </RoleLock>
    </form>
  );
}
