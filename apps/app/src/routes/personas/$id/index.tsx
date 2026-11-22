/**
 * `/personas/$id` (F-034 screens: Persona builder; T-044), from
 * design/screens/Persona.dc.html: one persona, its offer and version, who
 * sees it (AC-F034-4), and every part with its why note (AC-F034-1), edited
 * into a new version; earlier versions read only (AC-F034-2). The agent's
 * chat beside it is T-045's, the calibration sample and suggested changes
 * below it T-052's, "Research the rest" under those CR-121's and "Start from a
 * template" T-046's.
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
  TextLink,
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
import { AgentChat } from "../components/agent-chat/agent-chat.tsx";
import { AgentLayout } from "../components/agent-chat/agent-layout.tsx";
import { usePersonaAgent } from "../components/agent-chat/use-persona-agent.ts";
import { bodyOf, draftOf, EMPTY_DRAFT } from "../components/draft.ts";
import { PersonaEditor } from "../components/persona-editor.tsx";
import { PersonaView } from "../components/persona-view.tsx";
import "../components/personas.css";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { Sharing } from "../components/sharing.tsx";
import { usePersona, usePersonaChanges, type Persona } from "../queries.ts";
import { CalibrationPanel } from "../../review/components/calibration/calibration-panel.tsx";
import { ResearchPanel } from "../../review/components/research/research-body.tsx";

export const Route = createFileRoute("/personas/$id/")({
  component: PersonaScreen,
});

function VersionPicker({
  persona,
  onPick,
}: {
  persona: Persona;
  onPick: (version: number | undefined) => void;
}) {
  const versions = Array.from({ length: persona.version }, (_, index) => persona.version - index);
  return (
    <Select
      value={String(persona.contentVersion)}
      onValueChange={(value) => {
        const version = Number(value);
        onPick(version === persona.version ? undefined : version);
      }}
    >
      <SelectTrigger aria-label={t("personas.versionPick")} className="ce-persona__version">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {versions.map((version) => (
          <SelectItem key={version} value={String(version)}>
            {version === persona.version
              ? t("personas.versionCurrent", { version })
              : t("personas.versionNumber", { version })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Subtitle({ persona }: { persona: Persona }) {
  const { offer, contentVersion: version } = persona;
  if (offer === null) return t("personas.subtitleNoOffer", { version });
  return (
    <>
      {t("personas.subtitleOffer")}{" "}
      <TextLink asChild>
        <Link to="/offers/$id" params={{ id: offer.id }}>
          {offer.name ?? t("personas.offerGone")}
        </Link>
      </TextLink>
      {t("personas.subtitleVersion", { version })}
    </>
  );
}

function PersonaScreen() {
  const { id } = Route.useParams();
  const [viewing, setViewing] = useState<number | undefined>(undefined);
  const current = usePersona(id, undefined);
  const older = usePersona(id, viewing, viewing !== undefined);
  const changes = usePersonaChanges();
  const agent = usePersonaAgent(EMPTY_DRAFT);

  const back = <Link to="/personas">{t("personas.back")}</Link>;
  let body;
  if (current.isPending)
    body = <Skeleton className="ce-app-skeleton--title" aria-label={t("personas.loading")} />;
  else if (current.isError) body = <ApiProblem area="personas" error={current.error} />;
  else {
    const persona = current.data;
    const shown = viewing === undefined ? persona : older.data;
    body = (
      <>
<<<<<<< HEAD
        <div className="ce-persona__head">
          <div className="ce-persona__title">
            <h1 className="ui-display">{persona.name}</h1>
            <Subtitle persona={shown ?? persona} />
          </div>
          <VersionPicker persona={shown ?? persona} onPick={setViewing} />
          <ArchiveControl
            kind="persona"
            id={id}
            name={persona.name}
            archivedAt={persona.archivedAt}
          />
        </div>
=======
        <PageHeader
          back={back}
          title={persona.name}
          text={<Subtitle persona={shown ?? persona} />}
          actions={<VersionPicker persona={shown ?? persona} onPick={setViewing} />}
        />
>>>>>>> origin/claude/cool-allen-j9wuhm
        <Sharing persona={persona} share={changes.share} />
        {viewing === undefined ? (
          <>
            <AgentLayout
              chat={
                <AgentChat personaKey={id} draftNow={agent.draftNow} onDraft={agent.setProposal} />
              }
            >
              <PersonaEditor
                key={persona.version}
                initial={draftOf(persona)}
                proposal={agent.proposal}
                onDraftChange={agent.onDraftChange}
                offer={persona.offer}
                saveLabel={t("personas.editor.save", { version: persona.version + 1 })}
                saving={changes.save.isPending}
                error={changes.save.error}
                onSave={(draft) => {
                  changes.save.mutate(
                    { path: { id }, body: { ...bodyOf(draft), version: persona.version } },
                    {
                      onSuccess: (next) => {
                        agent.setProposal(null);
                        toast(t("personas.editor.saved", { version: next.version }));
                      },
                    },
                  );
                }}
              />
            </AgentLayout>
            <CalibrationPanel personaId={id} />
            <ResearchPanel personaId={id} />
          </>
        ) : (
          <>
            <Notice
              title={t("personas.olderTitle", { version: viewing })}
              actions={
                <Button
                  onClick={() => {
                    setViewing(undefined);
                  }}
                >
                  {t("personas.olderBack", { version: persona.version })}
                </Button>
              }
            >
              {t("personas.olderText", { version: persona.version })}
            </Notice>
            {older.isPending ? (
              <Skeleton className="ce-app-skeleton--row" aria-label={t("personas.loading")} />
            ) : older.isError ? (
              <ApiProblem area="personas" error={older.error} />
            ) : (
              <PersonaView persona={older.data} />
            )}
          </>
        )}
      </>
    );
  }

  return (
    <div className="ce-app-page">
      {current.isSuccess ? null : <BackLink>{back}</BackLink>}
      {body}
    </div>
  );
}
