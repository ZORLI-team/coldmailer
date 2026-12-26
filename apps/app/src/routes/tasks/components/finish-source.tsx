/**
 * Where a person has an answer from (CR-221): a first email may only use a
 * fact that comes with its page and the words copied from it.
 */
import { Field, Input } from "@ce/ui";
import { tkw } from "./messages.ts";

export interface Source {
  readonly page: string;
  readonly quote: string;
}
export const NO_SOURCE: Source = { page: "", quote: "" };

interface SourceFieldsProps {
  /** The answer's own label: several answers have these two fields. */
  label: string;
  source: Source;
  onChange: (source: Source) => void;
}

export function SourceFields({ label, source, onChange }: SourceFieldsProps) {
  return (
    <>
      <Field label={tkw("finish.page", { label })} hint={tkw("finish.pageHint")}>
        {(wiring) => (
          <Input
            {...wiring}
            inputMode="url"
            value={source.page}
            onChange={(event) => {
              onChange({ ...source, page: event.target.value });
            }}
          />
        )}
      </Field>
      {source.page.trim() === "" ? null : (
        <Field label={tkw("finish.quote", { label })} hint={tkw("finish.quoteHint")}>
          {(wiring) => (
            <Input
              {...wiring}
              value={source.quote}
              onChange={(event) => {
                onChange({ ...source, quote: event.target.value });
              }}
            />
          )}
        </Field>
      )}
    </>
  );
}
