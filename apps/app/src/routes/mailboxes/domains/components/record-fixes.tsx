/**
 * What to fix (the story of F-022): for each domain that does not pass, the
 * records that failed, why, and the exact record to add, its host and its
 * value each ready to copy (CR-129). SPF and DMARC can be written through
 * Cloudflare when a token is saved (AC-F022-4). A DKIM record that fails can
 * be checked under the selector the mail provider uses (CR-145, audit
 * finding R3), which only the API and agents could set before.
 */
import { Button, Field, Input, Notice, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useArriveAt } from "../../../../lib/arrive-at.ts";
import { mxw } from "../../components/messages.ts";
import type { DomainChanges, RecordCheck, SendingDomain } from "../queries.ts";
import { adviceOf, RECORD_LABEL } from "./labels.ts";

interface FixProps {
  domain: SendingDomain;
  record: RecordCheck;
  cloudflare: boolean;
  write: DomainChanges["write"];
  selector: DomainChanges["selector"];
}

/** The DKIM selector to check: the provider's, such as `google` or `selector1`; empty checks the usual ones. */
function DkimSelector({
  domain,
  selector,
}: {
  domain: SendingDomain;
  selector: DomainChanges["selector"];
}) {
  const [value, setValue] = useState(domain.dkimSelector ?? "");
  // The rows share one request: only the domain asked about shows it (CR-226).
  const mine = selector.variables?.path.id === domain.id;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    selector.mutate(
      { path: { id: domain.id }, body: { dkimSelector: trimmed === "" ? null : trimmed } },
      {
        onSuccess: () => {
          toast(mxw("sendingDomains.selector.saved", { domain: domain.domain }));
        },
      },
    );
  };
  return (
    <form
      className="ce-app-form__actions"
      aria-label={mxw("sendingDomains.selector.label", { domain: domain.domain })}
      onSubmit={submit}
    >
      <Field
        label={mxw("sendingDomains.selector.field")}
        hint={mxw("sendingDomains.selector.hint")}
      >
        <Input
          value={value}
          spellCheck={false}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
      </Field>
      <Button type="submit" busy={mine && selector.isPending} disabled={selector.isPending}>
        {mxw("sendingDomains.selector.check")}
      </Button>
      <ApiProblem area="sendingDomains" error={mine ? selector.error : null} />
    </form>
  );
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

function RecordFix({ domain, record, cloudflare, write, selector }: FixProps) {
  const { fix } = record;
  const label = mxw(RECORD_LABEL[record.kind]);
  const kind = record.kind === "spf" || record.kind === "dmarc" ? record.kind : null;
  const writes = ({ path, body }: NonNullable<typeof write.variables>) =>
    path.id === domain.id && body.records.some((each) => each === kind);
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
        {record.kind === "dkim" ? <DkimSelector domain={domain} selector={selector} /> : null}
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
            busy={write.isPending && writes(write.variables)}
            variant="primary"
            disabled={write.isPending}
            onClick={() => {
              write.mutate(
                { path: { id: domain.id }, body: { records: [kind] } },
                {
                  onSuccess: (answer) => {
                    const passes = answer.domain.status === "passing";
                    toast(
                      mxw(passes ? "sendingDomains.fix.written" : "sendingDomains.fix.waiting", {
                        record: label,
                        domain: domain.domain,
                      }),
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

interface RecordFixesProps {
  domains: readonly SendingDomain[];
  cloudflare: boolean;
  write: DomainChanges["write"];
  selector: DomainChanges["selector"];
}

function RecordList({
  domains,
  shown,
  ...props
}: RecordFixesProps & { shown: (record: RecordCheck) => boolean }) {
  return (
    <ul className="ce-app-settings__list">
      {domains.flatMap((domain) =>
        domain.records
          .filter(shown)
          .map((record) => (
            <RecordFix
              key={`${domain.id}-${record.kind}`}
              domain={domain}
              record={record}
              {...props}
            />
          )),
      )}
    </ul>
  );
}

export function RecordFixes(props: RecordFixesProps) {
  const failing = props.domains.filter((domain) => domain.status === "failing");
  useArriveAt("records-to-fix", failing.length > 0);
  if (failing.length === 0) return null;
  return (
    <section
      id="records-to-fix"
      className="ce-app-settings"
      aria-label={mxw("sendingDomains.fix.heading")}
    >
      <h2 className="ui-title">{mxw("sendingDomains.fix.heading")}</h2>
      <Notice tone="caution">{mxw("sendingDomains.fix.paused")}</Notice>
      <RecordList {...props} domains={failing} shown={(record) => record.status !== "pass"} />
    </section>
  );
}

/** Records that pass and could be better, on domains that can send (CR-168). */
export function RecordImprovements(props: RecordFixesProps) {
  const warned = (record: RecordCheck) => record.warning === "no_reports";
  const domains = props.domains.filter(
    (domain) => domain.status === "passing" && domain.records.some(warned),
  );
  if (domains.length === 0) return null;
  return (
    <section className="ce-app-settings" aria-label={mxw("sendingDomains.improve.heading")}>
      <h2 className="ui-title">{mxw("sendingDomains.improve.heading")}</h2>
      <p>{mxw("sendingDomains.improve.text")}</p>
      <RecordList {...props} domains={domains} shown={warned} />
    </section>
  );
}
