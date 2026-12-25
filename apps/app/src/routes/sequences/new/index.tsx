/**
 * `/sequences/new` (F-032; T-040): writing a new sequence, its first email
 * and follow-ups, beside the workspace's sending rules. Saved as version 1,
 * then its own screen opens. "Start from a template" copies one from the
 * shared library instead (AC-F035-2; CR-070).
 */
import { toast } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { AgentFill } from "../../../components/guide/agent-fill.tsx";
import { gt } from "../../../components/guide/messages.ts";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { sqw } from "../components/messages.ts";
import { bodyOf, EMPTY_DRAFT } from "../components/draft.ts";
import { SendingRules } from "../components/sending-rules.tsx";
import { SequenceEditor } from "../components/sequence-editor.tsx";
import { useSequencesStyles } from "../../../styles/screens/sequences.ts";
import { SequenceTemplatePicker } from "../components/template-picker/template-picker.tsx";
import { useSequenceChanges } from "../queries.ts";

export const Route = createFileRoute("/sequences/new/")({
  component: NewSequenceScreen,
});

function NewSequenceScreen() {
  useSequencesStyles();
  const changes = useSequenceChanges();
  const navigate = useNavigate();
  return (
    <div className="ce-app-page ce-sequence">
      <PageHeader
        back={<Link to={APP_ROUTES.sequences}>{sqw("sequences.back")}</Link>}
        title={sqw("sequences.newTitle")}
        text={sqw("sequences.newText")}
        actions={
          <>
            <AgentFill prompt={gt("for.sequence")} />
            <SequenceTemplatePicker />
          </>
        }
      />
      <SequenceEditor
        initial={EMPTY_DRAFT}
        isNew
        saveLabel={sqw("sequences.editor.create")}
        saving={changes.create.isPending}
        error={changes.create.error}
        onSave={(draft) => {
          changes.create.mutate(
            { body: bodyOf(draft) },
            {
              onSuccess: (sequence) => {
                toast(sqw("sequences.editor.created", { name: sequence.name }));
                void navigate({ to: APP_ROUTES.sequence, params: { id: sequence.id } });
              },
            },
          );
        }}
        aside={<SendingRules saveWindow={changes.saveWindow} saveSetting={changes.saveSetting} />}
      />
    </div>
  );
}
