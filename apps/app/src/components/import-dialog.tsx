/**
 * Imports one file: what it is for, the accepted format and a FileDrop, then
 * the import itself (restyled from the admin-dashboard's import dialog). The
 * screen that uses it supplies the words and what happens to the file.
 */
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  FileDrop,
} from "@ce/ui";
import { useState, type ReactNode } from "react";
import { t } from "../messages/index.ts";

export interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  text: ReactNode;
  /** The input's accept list, for example ".csv,text/csv". */
  accept: string;
  hint: ReactNode;
  importLabel: ReactNode;
  onImport: (file: File) => void;
}

export function ImportDialog({
  open,
  onOpenChange,
  title,
  text,
  accept,
  hint,
  importLabel,
  onImport,
}: ImportDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setFile(null);
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogBody>
        <FileDrop
          purpose={file === null ? t("import.purpose") : t("import.chosen", { name: file.name })}
          hint={hint}
          chooseLabel={t("import.choose")}
          accept={accept}
          onFiles={(files) => {
            setFile(files[0] ?? null);
          }}
        />
        <DialogFooter>
          <DialogClose asChild>
            <Button>{t("app.cancel")}</Button>
          </DialogClose>
          <Button
            variant="primary"
            disabled={file === null}
            onClick={() => {
              if (file !== null) onImport(file);
            }}
          >
            {importLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
