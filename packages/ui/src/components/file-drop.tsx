/**
 * FileDrop: takes a CSV by dragging or choosing a file, through a real file
 * input behind a Button (design/system/components/FileDrop).
 */
import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { Button } from "./button.tsx";

export interface FileDropProps {
  /** One line: what the file is for. */
  purpose: ReactNode;
  /** Accepted format and limits. */
  hint: ReactNode;
  /** The button's label, for example "Choose a CSV file". */
  chooseLabel: ReactNode;
  /** The input's accept list, for example ".csv,text/csv". */
  accept?: string;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  className?: string;
}

export function FileDrop({
  purpose,
  hint,
  chooseLabel,
  accept,
  disabled = false,
  onFiles,
  className,
}: FileDropProps) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    if (!disabled) onFiles([...event.dataTransfer.files]);
  };
  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) setOver(true);
  };

  return (
    <div
      data-slot="file-drop"
      className={cn("ce-filedrop", over && "ce-filedrop--over", className)}
      onDragOver={onDragOver}
      onDragLeave={() => {
        setOver(false);
      }}
      onDrop={onDrop}
    >
      <span className="ui-label">{purpose}</span>
      <span id={hintId} className="ui-small">
        {hint}
      </span>
      <Button
        disabled={disabled}
        aria-describedby={hintId}
        onClick={() => {
          input.current?.click();
        }}
      >
        {chooseLabel}
      </Button>
      <input
        ref={input}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
    </div>
  );
}
