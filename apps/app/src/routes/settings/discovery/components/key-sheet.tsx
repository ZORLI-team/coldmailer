/**
 * The side sheet that takes the workspace's own key for an outside provider
 * (an Exa, Hunter or ZeroBounce key; D-013, D-024). The key goes to the
 * vault and is never shown back, only its last characters. Saving needs a
 * recent sign-in, which the API asks for when it is too old.
 */
import type { ApiError } from "@ce/client";
import { Button, Field, Input, Sheet, SheetClose, SheetContent } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { diw } from "./messages.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

const FORM_ID = "outside-provider-key-form";

export interface KeySheetProps {
  /** The provider's name, as people know it. */
  name: string;
  saving: boolean;
  error: ApiError | null;
  onSave: (key: string) => void;
  onClose: () => void;
}

export function KeySheet({ name, saving, error, onSave, onClose }: KeySheetProps) {
  const [key, setKey] = useState("");
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (key.trim() !== "") onSave(key.trim());
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        title={diw("outsideProviders.keyTitle", { name })}
        description={diw("outsideProviders.keyText", { name })}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button
              busy={saving}
              type="submit"
              form={FORM_ID}
              variant="primary"
              disabled={saving || key.trim() === ""}
            >
              {diw("outsideProviders.keySave")}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} className="ce-app-form" onSubmit={onSubmit}>
          <Field label={diw("outsideProviders.keyLabel")} hint={diw("outsideProviders.keyHint")}>
            <Input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={key}
              onChange={(event) => {
                setKey(event.target.value);
              }}
            />
          </Field>
          <ApiProblem area="outsideProviders" error={error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}
