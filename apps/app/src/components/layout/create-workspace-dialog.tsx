/** Creates a BuildBase workspace from the switcher; it then appears in the list. */
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../messages/index.ts";

export interface CreateWorkspaceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateWorkspaceDialog({ open, onOpenChange }: CreateWorkspaceDialogProps) {
  const { createWorkspace } = useSaaSWorkspaces();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const onSubmit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") return;
    setSaving(true);
    setFailed(false);
    try {
      await createWorkspace(trimmed);
      toast(t("workspace.created", { name: trimmed }));
      setName("");
      onOpenChange(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={(event) => void onSubmit(event)} className="ce-app-form">
          <DialogBody>
            <DialogTitle>{t("workspace.createTitle")}</DialogTitle>
            <DialogDescription>{t("workspace.createText")}</DialogDescription>
          </DialogBody>
          <Field
            label={t("workspace.nameLabel")}
            error={failed ? t("workspace.createFailed") : undefined}
          >
            <Input
              value={name}
              autoComplete="organization"
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button">{t("app.cancel")}</Button>
            </DialogClose>
            <Button type="submit" variant="primary" disabled={saving || name.trim() === ""}>
              {t("workspace.createAction")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
