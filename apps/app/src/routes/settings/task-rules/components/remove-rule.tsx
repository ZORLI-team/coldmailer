/** Removing a rule for good, once the person confirms (CR-185). */
import { Button } from "@ce/ui";
import { useState } from "react";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { trw } from "./messages.ts";

export function RemoveRule({
  name,
  busy,
  onRemove,
}: {
  name: string;
  busy: boolean;
  onRemove: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        disabled={busy}
        onClick={() => {
          setAsking(true);
        }}
      >
        {trw("remove")}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={trw("remove.title", { rule: name })}
        text={trw("remove.text")}
        confirmLabel={trw("remove")}
        caution
        busy={busy}
        onConfirm={() => {
          setAsking(false);
          onRemove();
        }}
      />
    </>
  );
}
