/**
 * The workspace's compliance footer (CR-123, FLOW-2), from the
 * `compliance_footer` settings section: the postal address and opt-out line
 * every email sent outside a campaign ends with, and so do campaigns without
 * a footer of their own (CR-164). Enrolling a contact by hand needs both.
 * Owners and Admins change it (`settings.update`).
 */
import { Button, Field, Input, Loading, Notice, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { t } from "../../../messages/index.ts";
import { sqw } from "./messages.ts";
import { lw } from "../../campaigns/components/messages.ts";
import type { SequenceChanges } from "../queries.ts";
import {
  COMPLIANCE_FOOTER_SECTION,
  completeFooter,
  footerOf,
  useComplianceFooter,
  type Footer,
} from "../../../lib/compliance-footer.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export function ComplianceFooter({ save }: { save: SequenceChanges["saveSetting"] }) {
  const setting = useComplianceFooter();
  const [editing, setEditing] = useState<Footer | null>(null);
  const may = useHolds(SETTINGS_UPDATE) !== false;
  if (setting.isPending) return <Loading shape="row" label={t("app.loading")} />;
  if (setting.isLoadingError) return <ApiProblem area="sequences" error={setting.error} />;
  const current = footerOf(setting.data.setting.value);
  if (editing === null)
    return (
      <div className="ce-sequence__rule">
        <span className="ce-step__title">{sqw("sequences.footer.heading")}</span>
        {completeFooter(current) ? (
          <span className="ui-small">
            {current.optOutLine}
            <br />
            {current.postalAddress}
          </span>
        ) : (
          <Notice tone="caution" title={t("sequences.footer.missingTitle")}>
            {sqw("sequences.footer.missingText")}
          </Notice>
        )}
        <span className="ui-small">{sqw("sequences.rules.footerText")}</span>
        {may ? (
          <div>
            <Button
              variant="quiet"
              onClick={() => {
                save.reset();
                setEditing({
                  postalAddress: current.postalAddress,
                  optOutLine: current.optOutLine || lw("campaigns.rules.optOutDefault"),
                });
              }}
            >
              {sqw(completeFooter(current) ? "sequences.footer.change" : "sequences.footer.add")}
            </Button>
          </div>
        ) : (
          <span className="ui-small">{sqw("sequences.rules.settingsOnly")}</span>
        )}
      </div>
    );
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    save.mutate(
      {
        path: { section: COMPLIANCE_FOOTER_SECTION },
        body: {
          value: {
            postalAddress: editing.postalAddress.trim(),
            optOutLine: editing.optOutLine.trim(),
          },
          version: setting.data.setting.version,
        },
      },
      {
        onSuccess: () => {
          setEditing(null);
          toast(sqw("sequences.footer.saved"));
        },
      },
    );
  };
  return (
    <form
      className="ce-app-form ce-sequence__rule"
      aria-label={sqw("sequences.footer.heading")}
      onSubmit={onSubmit}
    >
      <Field label={lw("campaigns.rules.postalAddress")} hint={sqw("sequences.footer.postalHint")}>
        <Input
          value={editing.postalAddress}
          autoComplete="street-address"
          onChange={(event) => {
            setEditing({ ...editing, postalAddress: event.target.value });
          }}
        />
      </Field>
      <Field label={lw("campaigns.rules.optOut")}>
        <Input
          value={editing.optOutLine}
          onChange={(event) => {
            setEditing({ ...editing, optOutLine: event.target.value });
          }}
        />
      </Field>
      <div className="ce-app-form__actions">
        <Button
          busy={save.isPending}
          type="submit"
          variant="primary"
          disabled={save.isPending || !completeFooter(editing)}
        >
          {sqw("sequences.footer.save")}
        </Button>
        <Button
          onClick={() => {
            setEditing(null);
          }}
        >
          {t("app.cancel")}
        </Button>
      </div>
      <ApiProblem area="sequences" error={save.error} />
    </form>
  );
}
