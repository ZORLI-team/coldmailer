/**
 * `/sequences/$id` (F-032 screens: Campaign sequence, from
 * design/screens/Sequence.dc.html; T-040): one sequence's steps with their
 * AI slots, edited into a new version (AC-F032-4); earlier versions read
 * only; the sending rules beside them; and its enrolments, with stopping
 * one and enrolling another by hand.
 */
import {
  Button,
  Notice,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  toast,
} from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
<<<<<<< HEAD
import { ArchiveControl } from "../../../components/archive-control.tsx";
=======
import { BackLink, PageHeader } from "../../../components/layout/page-header.tsx";
>>>>>>> origin/claude/cool-allen-j9wuhm
import { t } from "../../../messages/index.ts";
import { bodyOf, draftOf } from "../components/draft.ts";
import { Enrolments } from "../components/enrolments.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { SendingRules } from "../components/sending-rules.tsx";
import { SequenceEditor } from "../components/sequence-editor.tsx";
import "../components/sequences.css";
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
      <SelectTrigger aria-label={t("sequences.versionPick")} className="ce-sequence__version">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {versions.map((version) => (
          <SelectItem key={version} value={String(version)}>
            {version === sequence.version
              ? t("sequences.versionCurrent", { version })
              : t("sequences.versionNumber", { version })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SequenceScreen() {
  const { id } = Route.useParams();
  const [viewing, setViewing] = useState<number | undefined>(undefined);
  const current = useSequence(id, undefined);
  const older = useSequence(id, viewing, viewing !== undefined);
  const changes = useSequenceChanges();

  const back = <Link to="/sequences">{t("sequences.back")}</Link>;
  let body;
  if (current.isPending)
    body = <Skeleton className="ce-app-skeleton--title" aria-label={t("sequences.loading")} />;
  else if (current.isError) body = <ApiProblem area="sequences" error={current.error} />;
  else {
    const sequence = current.data;
    const shown = viewing === undefined ? sequence : older.data;
    body = (
      <>
<<<<<<< HEAD
        <div className="ce-sequence__head">
          <div className="ce-sequence__title">
            <h1 className="ui-display">{sequence.name}</h1>
            <p className="ui-body">
              {t("sequences.subtitle", {
                version: sequence.version,
                steps: sequence.steps.length,
              })}
            </p>
          </div>
          <VersionPicker sequence={shown ?? sequence} onPick={setViewing} />
          <ArchiveControl
            kind="sequence"
            id={id}
            name={sequence.name}
            archivedAt={sequence.archivedAt}
          />
        </div>
=======
        <PageHeader
          back={back}
          title={sequence.name}
          text={t("sequences.subtitle", {
            version: sequence.version,
            steps: sequence.steps.length,
          })}
          actions={<VersionPicker sequence={shown ?? sequence} onPick={setViewing} />}
        />
>>>>>>> origin/claude/cool-allen-j9wuhm
        {viewing === undefined ? (
          <SequenceEditor
            key={sequence.version}
            initial={draftOf(sequence)}
            saveLabel={t("sequences.editor.save", { version: sequence.version + 1 })}
            saving={changes.save.isPending}
            error={changes.save.error}
            onSave={(draft, saved) => {
              changes.save.mutate(
                { path: { id }, body: { ...bodyOf(draft), version: sequence.version } },
                {
                  onSuccess: (next) => {
                    saved();
                    toast(
                      t("sequences.editor.saved", {
                        version: next.version,
                        previous: sequence.version,
                      }),
                    );
                  },
                },
              );
            }}
            aside={
              <SendingRules saveWindow={changes.saveWindow} saveSetting={changes.saveSetting} />
            }
          />
        ) : (
          <>
            <Notice
              title={t("sequences.olderTitle", { version: viewing })}
              actions={
                <Button
                  onClick={() => {
                    setViewing(undefined);
                  }}
                >
                  {t("sequences.olderBack", { version: sequence.version })}
                </Button>
              }
            >
              {t("sequences.olderText", { version: sequence.version })}
            </Notice>
            {older.isPending ? (
              <Skeleton className="ce-app-skeleton--row" aria-label={t("sequences.loading")} />
            ) : older.isError ? (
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

  return (
    <div className="ce-app-page ce-sequence">
      {current.isSuccess ? null : <BackLink>{back}</BackLink>}
      {body}
    </div>
  );
}
