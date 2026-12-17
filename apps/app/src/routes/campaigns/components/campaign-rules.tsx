/**
 * A campaign's sending rules (design/screens/Sequence.dc.html, Sending
 * rules): which mailboxes it sends from (its pool; each new enrolment takes
 * the least busy one that can send), the first email's subject lines tested
 * against each other (A/B; their slots read as chips and are added from a
 * menu, CR-123 UI-13), the footer every email ends with (postal
 * address and opt-out line; needed to launch, AC-F042-1), and the model it
 * writes with. Saved together; an archived campaign's rules are read only
 * (T-080).
 */
import { CAMPAIGN_SUBJECTS_MAX } from "@ce/core/constants";
import { Button, CheckboxField, Field, Input, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { lw } from "./messages.ts";
import { SlotPicker, withSlot } from "../../sequences/components/slot-picker.tsx";
import { SlotText } from "../../sequences/components/slot-text.tsx";
import { slotsOf } from "../../sequences/components/slots.ts";
import type { Campaign, CampaignChanges } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface CampaignRulesProps {
  campaign: Campaign;
  mailboxes: readonly { id: string; address: string; visibility: string }[];
  update: CampaignChanges["update"];
}

const SUBJECT_KEYS = ["a", "b"] as const;

export function CampaignRules({ campaign, mailboxes, update }: CampaignRulesProps) {
  const archived = campaign.status === "archived";
  const [pool, setPool] = useState<string[]>(campaign.mailboxIds);
  const [subjects, setSubjects] = useState<string[]>(
    Array.from({ length: CAMPAIGN_SUBJECTS_MAX }, (_, index) => campaign.subjects[index] ?? ""),
  );
  const [postalAddress, setPostalAddress] = useState(campaign.footer?.postalAddress ?? "");
  const [optOutLine, setOptOutLine] = useState(
    campaign.footer?.optOutLine ?? lw("campaigns.rules.optOutDefault"),
  );

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const footer =
      postalAddress.trim() === "" || optOutLine.trim() === ""
        ? null
        : { postalAddress: postalAddress.trim(), optOutLine: optOutLine.trim() };
    update.mutate(
      {
        path: { id: campaign.id },
        body: {
          mailboxIds: pool,
          subjects: subjects.map((each) => each.trim()).filter((each) => each !== ""),
          footer,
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
      <h2 className="ui-title">{lw("campaigns.rules.heading")}</h2>
      <fieldset className="ce-sequence__days-set">
        <legend className="ce-step__title">{lw("campaigns.rules.sendFrom")}</legend>
        {mailboxes.length === 0 ? (
          <span className="ui-small">{lw("campaigns.rules.noMailboxes")}</span>
        ) : (
          mailboxes.map((mailbox) => (
            <CheckboxField
              key={mailbox.id}
              label={mailbox.address}
              disabled={archived}
              checked={pool.includes(mailbox.id)}
              onCheckedChange={(checked) => {
                setPool((current) =>
                  checked === true
                    ? [...current, mailbox.id]
                    : current.filter((id) => id !== mailbox.id),
                );
              }}
            />
          ))
        )}
        {mailboxes.some((each) => pool.includes(each.id) && each.visibility !== "shared") ? (
          <span className="ui-small">{lw("campaigns.rules.personalHint")}</span>
        ) : null}
      </fieldset>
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
      <Field label={lw("campaigns.rules.postalAddress")} hint={lw("campaigns.rules.postalHint")}>
        <Input
          disabled={archived}
          value={postalAddress}
          onChange={(event) => {
            setPostalAddress(event.target.value);
          }}
        />
      </Field>
      <Field label={lw("campaigns.rules.optOut")}>
        <Input
          disabled={archived}
          value={optOutLine}
          onChange={(event) => {
            setOptOutLine(event.target.value);
          }}
        />
      </Field>
      <div className="ce-sequence__rule">
        <span className="ce-step__title">{lw("campaigns.rules.model")}</span>
        <span className="ui-small">
          {campaign.models.length === 0
            ? lw("campaigns.rules.modelDefault")
            : campaign.models.map((model) => `${model.provider} ${model.model}`).join(", ")}
        </span>
      </div>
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
    </form>
  );
}
