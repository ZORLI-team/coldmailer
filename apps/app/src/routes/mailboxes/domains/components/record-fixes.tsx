/**
 * What to fix (the story of F-022): for each domain that does not pass, the
 * records that failed, why, and the exact record to add, its host and its
 * value each ready to copy (CR-129). SPF and DMARC can be written through
 * Cloudflare when a token is saved (AC-F022-4).
 */
import { Button, Field, Input, Notice, toast } from "@ce/ui";
import { mxw } from "../../components/messages.ts";
import type { DomainChanges, RecordCheck, SendingDomain } from "../queries.ts";
import { adviceOf, RECORD_LABEL } from "./labels.ts";

interface FixProps {
  domain: SendingDomain;
  record: RecordCheck;
  cloudflare: boolean;
  write: DomainChanges["write"];
}

function copy(text: string): void {
  void navigator.clipboard.writeText(text).then(
    () => {
      toast(mxw("sendingDomains.fix.copied"));
    },
    () => {
      toast(mxw("sendingDomains.fix.copyFailed"));
    },
  );
}

function RecordFix({ domain, record, cloudflare, write }: FixProps) {
  const { fix } = record;
  const label = mxw(RECORD_LABEL[record.kind]);
  const kind = record.kind === "spf" || record.kind === "dmarc" ? record.kind : null;
  const writable = cloudflare && fix?.writable === true && kind !== null;
  return (
    <li className="ce-app-settings__row">
      <div className="ce-app-settings__text">
        <span className="ce-app-settings__title">
          {mxw("sendingDomains.fix.title", { record: label, domain: domain.domain })}
        </span>
        <span className="ui-small">{mxw(adviceOf(record))}</span>
        {fix === null ? null : (
          <>
            <Field label={mxw("sendingDomains.fix.host", { type: fix.type })}>
              <Input readOnly value={fix.host} spellCheck={false} />
            </Field>
            {fix.value === null ? null : (
              <Field label={mxw("sendingDomains.fix.value")}>
                <Input readOnly value={fix.value} spellCheck={false} />
              </Field>
            )}
          </>
        )}
      </div>
      <div className="ce-app-form__actions">
        {fix === null ? null : (
          <Button
            onClick={() => {
              copy(fix.host);
            }}
            aria-label={mxw("sendingDomains.fix.copyHostNamed", {
              record: label,
              domain: domain.domain,
            })}
          >
            {mxw("sendingDomains.fix.copyHost")}
          </Button>
        )}
        {fix?.value == null ? null : (
          <Button
            onClick={() => {
              copy(fix.value ?? "");
            }}
            aria-label={mxw("sendingDomains.fix.copyNamed", {
              record: label,
              domain: domain.domain,
            })}
          >
            {mxw("sendingDomains.fix.copy")}
          </Button>
        )}
        {writable ? (
          <Button
            busy={write.isPending}
            variant="primary"
            disabled={write.isPending}
            onClick={() => {
              write.mutate(
                { path: { id: domain.id }, body: { records: [kind] } },
                {
                  onSuccess: () => {
                    toast(
                      mxw("sendingDomains.fix.written", { record: label, domain: domain.domain }),
                    );
                  },
                },
              );
            }}
          >
            {mxw("sendingDomains.fix.write")}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function RecordFixes(props: {
  domains: readonly SendingDomain[];
  cloudflare: boolean;
  write: DomainChanges["write"];
}) {
  const failing = props.domains.filter((domain) => domain.status === "failing");
  if (failing.length === 0) return null;
  return (
    <section
      id="records-to-fix"
      className="ce-app-settings"
      aria-label={mxw("sendingDomains.fix.heading")}
    >
      <h2 className="ui-title">{mxw("sendingDomains.fix.heading")}</h2>
      <Notice tone="caution">{mxw("sendingDomains.fix.paused")}</Notice>
      <ul className="ce-app-settings__list">
        {failing.flatMap((domain) =>
          domain.records
            .filter((record) => record.status !== "pass")
            .map((record) => (
              <RecordFix
                key={`${domain.id}-${record.kind}`}
                domain={domain}
                record={record}
                cloudflare={props.cloudflare}
                write={props.write}
              />
            )),
        )}
      </ul>
    </section>
  );
}
