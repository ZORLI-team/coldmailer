/**
 * Company details (CR-164): the one place for what every email says about
 * the company, used as `{{our_...}}` tags, and the footer of cold email (its
 * postal address and opt-out line, the `compliance_footer` setting campaigns
 * fall back to). Members see it; Owners and Admins change it
 * (settings.update).
 */
import { MERGE_TAG_VALUE_MAX_CHARACTERS } from "@ce/core/constants";
import { SETTINGS_UPDATE } from "@ce/core/permissions";
import { Button, Field, Input, Sheet, SheetClose, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { CustomTags } from "../../../../components/merge-tags/custom-tags.tsx";
import {
  COMPANY_DETAILS_SECTION,
  companyOf,
  useCompanyDetails,
  useSaveCompany,
  type CompanyDetails,
} from "../../../../components/merge-tags/queries.ts";
import { TagPicker } from "../../../../components/merge-tags/tag-items.tsx";
import { filledTags, tagsReady, tagToken } from "../../../../components/merge-tags/tags.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import {
  COMPLIANCE_FOOTER_SECTION,
  footerOf,
  useComplianceFooter,
  type Footer,
} from "../../../../lib/compliance-footer.ts";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import { cdw } from "./messages.ts";

const FORM_ID = "company-details-form";
const FIELDS = [
  { key: "name", tag: "our_company", type: "text", complete: "organization" },
  { key: "email", tag: "our_email", type: "email", complete: "off" },
  { key: "phone", tag: "our_phone", type: "tel", complete: "off" },
  { key: "website", tag: "our_website", type: "url", complete: "off" },
] as const;

const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

interface CompanySheetProps {
  company: CompanyDetails;
  footer: Footer;
  versions: { company: number; footer: number };
  onClose: () => void;
}

function CompanySheet({ company, footer, versions, onClose }: CompanySheetProps) {
  const saveCompany = useSaveCompany();
  const saveFooter = useSaveCompany();
  const [draft, setDraft] = useState(company);
  const [lines, setLines] = useState(footer);
  const busy = saveCompany.isPending || saveFooter.isPending;
  const onSubmit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const details = { ...draft, tags: filledTags(draft.tags) };
    const ending = {
      postalAddress: lines.postalAddress.trim(),
      optOutLine: lines.optOutLine.trim(),
    };
    try {
      // Two settings: what did not change is not written again.
      if (!same(details, company))
        await saveCompany.mutateAsync({
          path: { section: COMPANY_DETAILS_SECTION },
          body: { value: details, version: versions.company },
        });
      if (!same(ending, footer))
        await saveFooter.mutateAsync({
          path: { section: COMPLIANCE_FOOTER_SECTION },
          body: { value: ending, version: versions.footer },
        });
    } catch {
      return; // Shown below, from the change that failed; the sheet keeps what was typed.
    }
    toast(cdw("company.saved"));
    onClose();
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        title={cdw("company.dialogTitle")}
        description={cdw("company.dialogText")}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button
              busy={busy}
              type="submit"
              form={FORM_ID}
              variant="primary"
              disabled={busy || !tagsReady("company", draft.tags)}
            >
              {cdw("company.save")}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} className="ce-app-form" onSubmit={(event) => void onSubmit(event)}>
          {FIELDS.map(({ key, tag, type, complete }) => (
            <Field
              key={key}
              label={cdw(`company.${key}`)}
              hint={cdw("company.usedAs", { token: tagToken(tag) })}
            >
              <Input
                type={type}
                autoComplete={complete}
                maxLength={MERGE_TAG_VALUE_MAX_CHARACTERS}
                value={draft[key]}
                onChange={(event) => {
                  setDraft({ ...draft, [key]: event.target.value });
                }}
              />
            </Field>
          ))}
          <h3 className="ui-heading">{cdw("company.footer")}</h3>
          <p className="ui-small">{cdw("company.footerText")}</p>
          <Field
            label={cdw("company.address")}
            hint={cdw("company.addressHint", { token: tagToken("our_address") })}
          >
            <Input
              autoComplete="street-address"
              value={lines.postalAddress}
              onChange={(event) => {
                setLines({ ...lines, postalAddress: event.target.value });
              }}
            />
          </Field>
          <Field label={cdw("company.optOut")} hint={cdw("company.optOutHint")}>
            <Input
              value={lines.optOutLine}
              onChange={(event) => {
                setLines({ ...lines, optOutLine: event.target.value });
              }}
            />
          </Field>
          <TagPicker
            unsubscribe
            field={cdw("company.optOutField")}
            onPick={(token) => {
              setLines({ ...lines, optOutLine: `${lines.optOutLine.trimEnd()} ${token}`.trim() });
            }}
          />
          <CustomTags
            level="company"
            tags={draft.tags}
            onChange={(tags) => {
              setDraft({ ...draft, tags });
            }}
          />
          <ApiProblem area="company" error={saveCompany.error ?? saveFooter.error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}

function summaryOf(company: CompanyDetails, footer: Footer): string {
  const known = [company.name, company.website, company.email, company.phone].filter(
    (each) => each !== "",
  );
  const noFooter = footer.postalAddress.trim() === "" || footer.optOutLine.trim() === "";
  if (known.length === 0 && noFooter) return cdw("company.off");
  return [
    [...known, footer.postalAddress].filter((each) => each !== "").join(", "),
    ...(noFooter ? [cdw("company.noFooter")] : []),
  ].join(". ");
}

export function CompanySettings() {
  const details = useCompanyDetails();
  const footing = useComplianceFooter();
  const [editing, setEditing] = useState(false);
  const mayUpdate = useHolds(SETTINGS_UPDATE) !== false;
  const ready = details.data !== undefined && footing.data !== undefined;
  const company = companyOf(details.data?.setting.value ?? {});
  const footer = footerOf(footing.data?.setting.value ?? {});
  const text =
    details.isError || footing.isError
      ? cdw("company.unavailable")
      : ready
        ? summaryOf(company, footer)
        : t("app.loading");
  return (
    <section id="company-details" className="ce-app-settings" aria-label={cdw("company.heading")}>
      <h2 className="ui-title">{cdw("company.heading")}</h2>
      <ul className="ce-app-settings__list">
        <SettingsRow
          title={cdw("company.title")}
          text={text}
          action={
            mayUpdate ? (
              <Button
                disabled={!ready}
                onClick={() => {
                  setEditing(true);
                }}
              >
                {cdw("company.edit")}
              </Button>
            ) : null
          }
        />
      </ul>
      {editing && ready ? (
        <CompanySheet
          company={company}
          footer={footer}
          versions={{
            company: details.data.setting.version,
            footer: footing.data.setting.version,
          }}
          onClose={() => {
            setEditing(false);
          }}
        />
      ) : null}
    </section>
  );
}
