/**
 * Confirms an address an agent gave (CR-243): the person saves it as it is,
 * and it then counts as one they gave. Until then no email to it is approved
 * automatically.
 */
import { Button, toast } from "@ce/ui";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { usePersonSave } from "../../companies/queries.ts";
import { useHolds } from "../../../lib/access.ts";
import { rw } from "./messages.ts";

export function ConfirmAddress({ contactId, address }: { contactId: string; address: string }) {
  const mayConfirm = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const save = usePersonSave();
  if (!mayConfirm) return null;
  return (
    <>
      <Button
        busy={save.isPending}
        disabled={save.isPending}
        onClick={() => {
          save.mutate(
            { path: { id: contactId }, body: { email: address } },
            { onSuccess: () => toast(rw("review.address.confirmed")) },
          );
        }}
      >
        {rw("review.address.confirm")}
      </Button>
      <ApiProblem area="companies" error={save.error} />
    </>
  );
}
