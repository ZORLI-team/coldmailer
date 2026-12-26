/**
 * "Start from a template" on the new sequence screen (F-035, AC-F035-2;
 * CR-070): lists the library's sequence templates, an industry's playbook
 * or all of them, and starts one, which copies it into the workspace as a
 * new sequence at version 1; then the copy opens.
 */
import { Button, toast } from "@ce/ui";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { sqw } from "../messages.ts";
import { pew } from "../../../personas/components/messages.ts";
import { LibrarySheet } from "../../../personas/components/template-picker/library-sheet.tsx";
import {
  useSequenceTemplates,
  useStartSequenceTemplate,
  type SequenceTemplate,
} from "./queries.ts";

function summaryOf(template: SequenceTemplate): string {
  const days = template.steps.reduce((total, step) => total + step.delayDays, 0);
  return sqw("templates.sequence.steps", { steps: template.steps.length, days });
}

function SequenceLibrary({ onClose }: { onClose: () => void }) {
  const [industry, setIndustry] = useState<string | null>(null);
  const templates = useSequenceTemplates(industry);
  const start = useStartSequenceTemplate();
  const navigate = useNavigate();
  return (
    <LibrarySheet
      title={sqw("templates.sequence.title")}
      text={sqw("templates.sequence.text")}
      emptyTitle={sqw("templates.sequence.emptyTitle")}
      emptyText={sqw("templates.sequence.emptyText")}
      templates={templates}
      industry={industry}
      onIndustry={setIndustry}
      summary={summaryOf}
      starting={start.isPending}
      startError={start.error}
      onStart={(template) => {
        start.mutate(
          { path: { id: template.id }, body: {} },
          {
            onSuccess: (sequence) => {
              toast(sqw("templates.sequence.started", { name: sequence.name }));
              onClose();
              void navigate({ to: APP_ROUTES.sequence, params: { id: sequence.id } });
            },
          },
        );
      }}
      onClose={onClose}
    />
  );
}

export function SequenceTemplatePicker() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        onClick={() => {
          setOpen(true);
        }}
      >
        {pew("templates.open")}
      </Button>
      {open ? (
        <SequenceLibrary
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
