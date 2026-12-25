/**
 * The footer a campaign's emails end with (AC-F042-1; CR-164): the
 * workspace's, written once in Settings, unless this campaign has its own.
 * Without a workspace footer the campaign's own is asked for, as before.
 */
import { CheckboxField, Field, Input, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { TagPicker } from "../../../components/merge-tags/tag-items.tsx";
import {
  completeFooter,
  footerOf,
  useComplianceFooter,
  type Footer,
} from "../../../lib/compliance-footer.ts";
import { lw } from "./messages.ts";

const trimmed = (footer: Footer): Footer => ({
  postalAddress: footer.postalAddress.trim(),
  optOutLine: footer.optOutLine.trim(),
});

export interface CampaignFooterChoice {
  /** The workspace's footer, or null while there is none. */
  readonly shared: Footer | null;
  readonly own: boolean;
  readonly lines: Footer;
  /** What to save: the campaign's own footer, or null for the workspace's. */
  readonly value: Footer | null;
  /** Emails would end with a complete footer. */
  readonly ready: boolean;
  readonly setOwn: (own: boolean) => void;
  readonly setLines: (lines: Footer) => void;
}

export function useCampaignFooter(saved: Footer | null): CampaignFooterChoice {
  const setting = useComplianceFooter();
  const workspace = footerOf(setting.data?.setting.value ?? {});
  const shared = completeFooter(workspace) ? workspace : null;
  const [picked, setOwn] = useState(saved !== null);
  const [lines, setLines] = useState<Footer>(
    saved ?? { postalAddress: "", optOutLine: lw("campaigns.rules.optOutDefault") },
  );
  const own = picked || shared === null;
  const complete = completeFooter(lines);
  return {
    shared,
    own,
    lines,
    value: own && complete ? trimmed(lines) : null,
    ready: own ? complete : true,
    setOwn,
    setLines,
  };
}

export function CampaignFooterFields({
  choice,
  disabled = false,
}: {
  choice: CampaignFooterChoice;
  disabled?: boolean;
}) {
  const { shared, own, lines, setLines, setOwn } = choice;
  return (
    <>
      {shared === null ? null : (
        <>
          <p className="ui-small">
            {lw("campaigns.rules.footerShared")}
            <br />
            {shared.optOutLine}
            <br />
            {shared.postalAddress}
          </p>
          <CheckboxField
            label={lw("campaigns.rules.footerOwn")}
            disabled={disabled}
            checked={own}
            onCheckedChange={(checked) => {
              setOwn(checked === true);
            }}
          />
        </>
      )}
      {own ? (
        <>
          <Field
            label={lw("campaigns.rules.postalAddress")}
            hint={lw("campaigns.rules.postalHint")}
          >
            <Input
              disabled={disabled}
              value={lines.postalAddress}
              autoComplete="street-address"
              onChange={(event) => {
                setLines({ ...lines, postalAddress: event.target.value });
              }}
            />
          </Field>
          <Field label={lw("campaigns.rules.optOut")}>
            <Input
              disabled={disabled}
              value={lines.optOutLine}
              onChange={(event) => {
                setLines({ ...lines, optOutLine: event.target.value });
              }}
            />
          </Field>
          {disabled ? null : (
            <TagPicker
              unsubscribe
              field={lw("campaigns.rules.optOutField")}
              onPick={(token) => {
                setLines({ ...lines, optOutLine: `${lines.optOutLine.trimEnd()} ${token}`.trim() });
              }}
            />
          )}
          {shared === null ? (
            <TextLink asChild standalone>
              <Link to={APP_ROUTES.settings} hash="company-details">
                {lw("campaigns.rules.footerOnce")}
              </Link>
            </TextLink>
          ) : null}
        </>
      ) : null}
    </>
  );
}
