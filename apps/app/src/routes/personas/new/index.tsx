/**
 * `/personas/new` (F-034; T-044): building a persona part by part, each with
 * its why note (AC-F034-1). Saved as version 1, personal unless the person
 * shares it with the workspace (AC-F034-4); then its own screen opens.
 * "Start from a template" copies one from the shared library instead
 * (AC-F035-2; CR-070).
 */
import { Notice, toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { t } from "../../../messages/index.ts";
import { AgentFill } from "../../../components/guide/agent-fill.tsx";
import { gt } from "../../../components/guide/messages.ts";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { pew } from "../components/messages.ts";
import { bodyOf, EMPTY_DRAFT } from "../components/draft.ts";
import { PersonaEditor } from "../components/persona-editor.tsx";
import { PersonaTemplatePicker } from "../components/template-picker/template-picker.tsx";
import { usePersonasStyles } from "../../../styles/screens/personas.ts";
import { usePersonaChanges } from "../queries.ts";

export const Route = createFileRoute("/personas/new/")({
  component: NewPersonaScreen,
});

function NewPersonaScreen() {
  usePersonasStyles();
  const changes = usePersonaChanges();
  const mayAdd = useHolds(OFFERS_UPDATE) !== false;
  const navigate = useNavigate();
  return (
    <div className="ce-app-page">
      <PageHeader
        back={<Link to={APP_ROUTES.personas}>{pew("personas.back")}</Link>}
        title={pew("personas.newTitle")}
        text={pew("personas.newText")}
        actions={
          <>
            <AgentFill prompt={gt("for.persona")} />
            <PersonaTemplatePicker />
          </>
        }
      />
      {mayAdd ? (
        <PersonaEditor
          initial={EMPTY_DRAFT}
          offer={null}
          isNew
          saveLabel={pew("personas.editor.create")}
          saving={changes.create.isPending}
          error={changes.create.error}
          onSave={(draft, shared) => {
            changes.create.mutate(
              { body: { ...bodyOf(draft), scope: shared ? "shared" : "personal" } },
              {
                onSuccess: (persona) => {
                  toast(pew("personas.editor.created", { name: persona.name }));
                  void navigate({ to: APP_ROUTES.persona, params: { id: persona.id } });
                },
              },
            );
          }}
        />
      ) : (
        <Notice>{t("personas.forbidden")}</Notice>
      )}
    </div>
  );
}
