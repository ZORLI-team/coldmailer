/**
 * The mailboxes a campaign sends from, ticked (its pool). One in the pool
 * that this person's list does not hold, removed or a teammate's private one,
 * keeps a row, so it can be taken out (CR-226).
 */
import { CheckboxField, Loading } from "@ce/ui";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import type { useSendingMailboxes } from "../../sequences/queries.ts";
import { lw } from "./messages.ts";

export interface PoolFieldProps {
  mailboxes: ReturnType<typeof useSendingMailboxes>;
  pool: readonly string[];
  /** The pool as saved: a mailbox unticked here keeps its row until it is saved. */
  saved: readonly string[];
  disabled: boolean;
  onChange: (pool: string[]) => void;
}

export function PoolField({ mailboxes, pool, saved, disabled, onChange }: PoolFieldProps) {
  const known = mailboxes.data?.items ?? [];
  const row = (id: string, label: string) => (
    <CheckboxField
      key={id}
      label={label}
      disabled={disabled}
      checked={pool.includes(id)}
      onCheckedChange={(checked) => {
        onChange(checked === true ? [...pool, id] : pool.filter((each) => each !== id));
      }}
    />
  );
  let rows;
  if (mailboxes.isPending) rows = <Loading shape="row" label={lw("campaigns.rules.mailboxes")} />;
  else if (mailboxes.isLoadingError) rows = <ApiProblem area="campaigns" error={mailboxes.error} />;
  else {
    const gone = saved.filter((id) => !known.some((each) => each.id === id));
    rows =
      known.length + gone.length === 0 ? (
        <span className="ui-small">{lw("campaigns.rules.noMailboxes")}</span>
      ) : (
        <>
          {known.map((each) => row(each.id, each.address))}
          {gone.map((id) => row(id, lw("campaigns.rules.mailboxGone")))}
        </>
      );
  }
  return (
    <fieldset className="ce-sequence__days-set">
      <legend className="ce-step__title">{lw("campaigns.rules.sendFrom")}</legend>
      {rows}
      {known.some((each) => pool.includes(each.id) && each.visibility !== "shared") ? (
        <span className="ui-small">{lw("campaigns.rules.personalHint")}</span>
      ) : null}
    </fieldset>
  );
}
