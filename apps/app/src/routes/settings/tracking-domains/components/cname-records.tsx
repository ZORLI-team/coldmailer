/**
 * The records to add (AC-F045-1): for each domain that is not active, why,
 * and the CNAME to add at the company's DNS host, ready to copy. A paused
 * domain says new emails are not tracked through it until it is fixed
 * (AC-F045-3).
 */
import { Button, Field, Input, Notice, toast } from "@ce/ui";
import { tdw } from "./messages.ts";
import type { TrackingDomain } from "../queries.ts";
import { adviceOf } from "./labels.ts";

function copy(text: string): void {
  void navigator.clipboard.writeText(text).then(
    () => {
      toast(tdw("trackingDomains.copied"));
    },
    () => {
      toast(tdw("trackingDomains.copyFailed"));
    },
  );
}

function CnameRecord({ domain }: { domain: TrackingDomain }) {
  const { cname } = domain;
  return (
    <li className="ce-app-settings__row">
      <div className="ce-app-settings__text">
        <span className="ce-app-settings__title">
          {tdw("trackingDomains.fix.title", { hostname: domain.hostname })}
        </span>
        <span className="ui-small">{tdw(adviceOf(domain))}</span>
        <Field label={tdw("trackingDomains.fix.host")}>
          <Input readOnly value={cname.host} spellCheck={false} />
        </Field>
        {cname.value === null ? null : (
          <Field label={tdw("trackingDomains.fix.value")}>
            <Input readOnly value={cname.value} spellCheck={false} />
          </Field>
        )}
      </div>
      {cname.value === null ? null : (
        <div className="ce-app-form__actions">
          <Button
            onClick={() => {
              copy(cname.value ?? "");
            }}
            aria-label={tdw("trackingDomains.fix.copyNamed", { hostname: domain.hostname })}
          >
            {tdw("trackingDomains.fix.copy")}
          </Button>
        </div>
      )}
    </li>
  );
}

export function CnameRecords({ domains }: { domains: readonly TrackingDomain[] }) {
  const waiting = domains.filter((domain) => domain.status !== "active");
  if (waiting.length === 0) return null;
  const paused = waiting.some((domain) => domain.status === "paused");
  return (
    <section className="ce-app-settings" aria-label={tdw("trackingDomains.fix.heading")}>
      <h2 className="ui-title">{tdw("trackingDomains.fix.heading")}</h2>
      {paused ? <Notice tone="caution">{tdw("trackingDomains.fix.paused")}</Notice> : null}
      <ul className="ce-app-settings__list">
        {waiting.map((domain) => (
          <CnameRecord key={domain.id} domain={domain} />
        ))}
      </ul>
    </section>
  );
}
