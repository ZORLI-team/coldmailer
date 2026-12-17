/**
 * The workspace's compliance footer (CR-123, FLOW-2), from the
 * `compliance_footer` settings section: the postal address and opt-out line
 * every email sent outside a campaign ends with. Enrolling a contact by hand
 * needs both lines; a campaign's emails carry the campaign's own footer.
 * Owners and Admins change it (`settings.update`).
 */
import { Button, Field, Input, Notice, Skeleton, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";
import { sqw } from "./messages.ts";
import { lw } from "../../campaigns/components/messages.ts";
import {
  COMPLIANCE_FOOTER_SECTION,
  useComplianceFooter,
  type SequenceChanges,
} from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

interface Footer {
  postalAddress: string;
  optOutLine: string;
}

function footerOf(value: Record<string, unknown>): Footer {
  const line = (key: string) => (typeof value[key] === "string" ? value[key] : "");
  return { postalAddress: line("postalAddress"), optOutLine: line("optOutLine") };
}

function complete(footer: Footer): boolean {
  return footer.postalAddress.trim() !== "" && footer.optOutLine.trim() !== "";
}

export function ComplianceFooter({ save }: { save: SequenceChanges["saveSetting"] }) {
  const setting = useComplianceFooter();
  const [editing, setEditing] = useState<Footer | null>(null);
  if (setting.isPending) return <Skeleton shape="row" aria-label={t("app.loading")} />;
  if (setting.isError) return <ApiProblem area="sequences" error={setting.error} />;
  const current = footerOf(setting.data.setting.value);
  if (editing === null)
    return (
      <div className="ce-sequence__rule">
        <span className="ce-step__title">{sqw("sequences.footer.heading")}</span>
        {complete(current) ? (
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
            {sqw(complete(current) ? "sequences.footer.change" : "sequences.footer.add")}
          </Button>
        </div>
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
          disabled={save.isPending || !complete(editing)}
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
