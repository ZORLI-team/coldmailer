/**
 * "Start from a template" on the new persona screen (F-035, AC-F035-2;
 * CR-070): lists the library's persona templates, an industry's playbook or
 * all of them, and starts one, which copies it into the workspace as the
 * member's own personal persona at version 1; then the copy opens.
 */
import { Button, toast } from "@ce/ui";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { pew } from "../messages.ts";
import { LibrarySheet } from "./library-sheet.tsx";
import { usePersonaTemplates, useStartPersonaTemplate, type PersonaTemplate } from "./queries.ts";

function summaryOf(template: PersonaTemplate): string {
  const titles = template.persona.titles.values;
  return titles.length === 0
    ? pew("templates.persona.noTitles")
    : pew("templates.persona.titles", { titles: titles.join(", ") });
}

function PersonaLibrary({ onClose }: { onClose: () => void }) {
  const [industry, setIndustry] = useState<string | null>(null);
  const templates = usePersonaTemplates(industry);
  const start = useStartPersonaTemplate();
  const navigate = useNavigate();
  return (
    <LibrarySheet
      title={pew("templates.persona.title")}
      text={pew("templates.persona.text")}
      emptyTitle={pew("templates.persona.emptyTitle")}
      emptyText={pew("templates.persona.emptyText")}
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
            onSuccess: (persona) => {
              toast(pew("templates.persona.started", { name: persona.name }));
              onClose();
              void navigate({ to: APP_ROUTES.persona, params: { id: persona.id } });
            },
          },
        );
      }}
      onClose={onClose}
    />
  );
}

export function PersonaTemplatePicker() {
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
        <PersonaLibrary
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
