/**
 * `/sequences/$id` (F-032 screens: Campaign sequence, from
 * design/screens/Sequence.dc.html; T-040): one sequence's steps with their
 * AI slots, edited into a new version (AC-F032-4); earlier versions read
 * only; the sending rules beside them; and its enrolments, with stopping
 * one and enrolling another by hand.
 */
import {
  Button,
  Loading,
  Notice,
  toast,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { AgentFill } from "../../../components/guide/agent-fill.tsx";
import { gt } from "../../../components/guide/messages.ts";
import { BackLink, PageHeader } from "../../../components/layout/page-header.tsx";
import { ScreenPart } from "../../../components/layout/screen-tabs.tsx";
import { useEditingBase } from "../../../lib/editing-base.ts";
import { ArchiveControl } from "../../../components/archive-control.tsx";
import { sqw } from "../components/messages.ts";
import { bodyOf, draftOf } from "../components/draft.ts";
import { Enrolments } from "../components/enrolments.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { SendingRules } from "../components/sending-rules.tsx";
import { SequenceEditor } from "../components/sequence-editor.tsx";
import { useSequencesStyles } from "../../../styles/screens/sequences.ts";
import { StepsView } from "../components/steps-view.tsx";
import { useSequence, useSequenceChanges, type Sequence } from "../queries.ts";

export const Route = createFileRoute("/sequences/$id/")({
  component: SequenceScreen,
});

function VersionPicker({
  sequence,
  onPick,
}: {
  sequence: Sequence;
  onPick: (version: number | undefined) => void;
}) {
  const versions = Array.from({ length: sequence.version }, (_, index) => sequence.version - index);
  return (
    <Select
      value={String(sequence.stepsVersion)}
      onValueChange={(value) => {
        const version = Number(value);
        onPick(version === sequence.version ? undefined : version);
      }}
    >
      <SelectTrigger aria-label={sqw("sequences.versionPick")} className="ce-sequence__version">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {versions.map((version) => (
          <SelectItem key={version} value={String(version)}>
            {version === sequence.version
              ? sqw("sequences.versionCurrent", { version })
              : sqw("sequences.versionNumber", { version })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface SequenceBodyProps {
  sequence: Sequence;
  back: ReactNode;
  /** Reads the latest saved version again. */
  onDiscard: () => void;
}

/** The sequence: its latest version edited, or an earlier one read, with its contacts below. */
function SequenceBody({ sequence, back, onDiscard }: SequenceBodyProps) {
  const { id } = sequence;
  const [viewing, setViewing] = useState<number | undefined>(undefined);
  const older = useSequence(id, viewing, viewing !== undefined);
  const changes = useSequenceChanges();
  const { base, setBase, setUnsaved } = useEditingBase(sequence);
  const shown = viewing === undefined ? sequence : older.data;
  return (
    <>
      <PageHeader
        back={back}
        title={sequence.name}
        text={sqw("sequences.subtitle", {
          version: sequence.version,
          steps: sequence.steps.length,
        })}
        actions={
          <>
            {sequence.archivedAt === undefined ? (
              <AgentFill prompt={gt("for.sequenceEdit", { name: sequence.name })} />
            ) : null}
            <VersionPicker sequence={shown ?? sequence} onPick={setViewing} />
            <ArchiveControl
              kind="sequence"
              id={id}
              name={sequence.name}
              archivedAt={sequence.archivedAt}
            />
          </>
        }
      />
      {/* Kept while an earlier version is read, so typing is not lost (CR-226). */}
      <ScreenPart shown={viewing === undefined}>
        <SequenceEditor
          key={base.version}
          onDirty={setUnsaved}
          onDiscard={() => {
            changes.save.reset();
            onDiscard();
          }}
          initial={draftOf(base)}
          saveLabel={sqw("sequences.editor.save", { version: base.version + 1 })}
          saving={changes.save.isPending}
          error={changes.save.error}
          onSave={(draft, saved) => {
            changes.save.mutate(
              { path: { id }, body: { ...bodyOf(draft), version: base.version } },
              {
                onSuccess: (next) => {
                  saved();
                  setBase(next);
                  toast(
                    sqw("sequences.editor.saved", {
                      version: next.version,
                      previous: base.version,
                    }),
                  );
                },
              },
            );
          }}
          aside={
            <SendingRules
              saveWindow={changes.saveWindow}
              saveSetting={changes.saveSetting}
              tracking={{
                sequenceId: id,
                version: sequence.version,
                steps: sequence.steps.length,
              }}
            />
          }
        />
      </ScreenPart>
      {viewing === undefined ? null : (
        <>
          <Notice
            title={sqw("sequences.olderTitle", { version: viewing })}
            actions={
              <Button
                onClick={() => {
                  setViewing(undefined);
                }}
              >
                {sqw("sequences.olderBack", { version: sequence.version })}
              </Button>
            }
          >
            {sqw("sequences.olderText", { version: sequence.version })}
          </Notice>
          {older.isPending ? (
            <Loading shape="row" label={sqw("sequences.loading")} />
          ) : older.isLoadingError ? (
            <ApiProblem area="sequences" error={older.error} />
          ) : (
            <StepsView steps={older.data.steps} />
          )}
        </>
      )}
      <Enrolments sequence={sequence} changes={changes} />
    </>
  );
}

function SequenceScreen() {
  useSequencesStyles();
  const { id } = Route.useParams();
  const current = useSequence(id, undefined);
  const back = <Link to={APP_ROUTES.sequences}>{sqw("sequences.back")}</Link>;
  return (
    <div className="ce-app-page ce-sequence">
      {current.data !== undefined ? (
        <SequenceBody
          key={id}
          sequence={current.data}
          back={back}
          onDiscard={() => void current.refetch()}
        />
      ) : (
        <>
          <BackLink>{back}</BackLink>
          {current.isLoadingError ? (
            <ApiProblem area="sequences" error={current.error} />
          ) : (
            <Loading shape="page" label={sqw("sequences.loading")} />
          )}
        </>
      )}
    </div>
  );
}
