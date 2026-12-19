/**
 * Where an import comes from: a CSV file, dropped or chosen (FileDrop), or
 * a pasted list of domains or website addresses. A file larger than an
 * import takes is refused here, before it is sent.
 */
import { IMPORT_CSV_MAX_CHARACTERS, IMPORT_ROWS_MAX } from "@ce/core/constants";
import { Button, Field, FileDrop, Notice, SegmentedControl, Textarea } from "@ce/ui";
import { useState } from "react";
import { formatCount } from "../../../lib/format.ts";
import { readText } from "../../../lib/read-text.ts";
import { t } from "../../../messages/index.ts";
import { cow } from "./messages.ts";

export type SourceKind = "csv" | "domains";

export interface CsvFile {
  readonly text: string;
  readonly fileName: string;
}

export function SourceStep({
  kind,
  onKind,
  busy,
  onFile,
  onDomains,
}: {
  kind: SourceKind;
  onKind: (kind: SourceKind) => void;
  busy: boolean;
  onFile: (file: CsvFile) => void;
  onDomains: (domains: string) => void;
}) {
  const [domains, setDomains] = useState("");
  const [tooLarge, setTooLarge] = useState<string | null>(null);
  return (
    <section className="ce-import__step" aria-label={cow("companies.source.label")}>
      <SegmentedControl
        label={cow("companies.source.label")}
        options={[
          { value: "csv", label: cow("companies.source.csv") },
          { value: "domains", label: cow("companies.source.domains") },
        ]}
        value={kind}
        onValueChange={onKind}
      />
      {kind === "csv" ? (
        <>
          <FileDrop
            purpose={cow("companies.source.drop")}
            hint={cow("companies.source.dropHint", { rows: formatCount(IMPORT_ROWS_MAX) })}
            chooseLabel={cow("companies.source.choose")}
            accept=".csv,text/csv,text/plain"
            disabled={busy}
            onFiles={(files) => {
              const [file] = files;
              if (file === undefined) return;
              void readText(file).then((text) => {
                if (text.length > IMPORT_CSV_MAX_CHARACTERS) {
                  setTooLarge(file.name);
                  return;
                }
                setTooLarge(null);
                onFile({ text, fileName: file.name });
              });
            }}
          />
          {tooLarge === null ? null : (
            <Notice tone="caution" title={t("companies.problemTitle")} role="alert">
              {cow("companies.source.tooLarge", { name: tooLarge })}
            </Notice>
          )}
        </>
      ) : (
        <form
          className="ce-import__step"
          aria-label={cow("companies.source.domains")}
          onSubmit={(event) => {
            event.preventDefault();
            if (domains.trim() !== "") onDomains(domains);
          }}
        >
          <Field
            label={cow("companies.source.domainsLabel")}
            hint={cow("companies.source.domainsHint")}
          >
            <Textarea
              className="ce-import__domains"
              value={domains}
              onChange={(event) => {
                setDomains(event.target.value);
              }}
            />
          </Field>
          <div className="ce-app-form__actions">
            <Button busy={busy} type="submit" disabled={busy || domains.trim() === ""}>
              {cow("companies.source.check")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
