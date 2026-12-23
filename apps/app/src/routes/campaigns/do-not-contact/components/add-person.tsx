/**
 * Adding one person to do-not-contact by their address (CR-164), such as
 * someone who asked by phone. It holds in every workspace and cannot be
 * undone, so it asks first. Only a hash of the address is kept, which is why
 * people are not in the list below it.
 */
import { Button, Field, Input, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { lw } from "../../components/messages.ts";
import type { DoNotContactChanges } from "../../queries.ts";

export function AddPerson({ suppress }: { suppress: DoNotContactChanges["suppress"] }) {
  const [email, setEmail] = useState("");
  const [asking, setAsking] = useState(false);
  const address = email.trim();
  return (
    <>
      <form
        className="ce-sequence__rules"
        aria-label={lw("campaigns.dnc.personLabel")}
        onSubmit={(event: SyntheticEvent) => {
          event.preventDefault();
          setAsking(true);
        }}
      >
        <Field label={lw("campaigns.dnc.person")} hint={lw("campaigns.dnc.personHint")}>
          <Input
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
          />
        </Field>
        <ApiProblem area="campaigns" error={suppress.error} />
        <div>
          <Button type="submit" disabled={suppress.isPending || address === ""}>
            {lw("campaigns.dnc.personAdd")}
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={lw("campaigns.dnc.personConfirmTitle", { email: address })}
        text={lw("campaigns.dnc.personConfirmText")}
        confirmLabel={lw("campaigns.dnc.personConfirm")}
        caution
        busy={suppress.isPending}
        onConfirm={() => {
          suppress.mutate(
            { body: { email: address } },
            {
              onSuccess: () => {
                setEmail("");
                toast(lw("campaigns.dnc.personAdded"));
              },
              onSettled: () => {
                setAsking(false);
              },
            },
          );
        }}
      />
    </>
  );
}
