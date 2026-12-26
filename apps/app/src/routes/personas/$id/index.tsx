/**
 * `/personas/$id` (F-034 screens: Persona builder; T-044), from
 * design/screens/Persona.dc.html: one persona, its offer and version, who
 * sees it (AC-F034-4), and every part with its why note (AC-F034-1), edited
 * into a new version; earlier versions read only (AC-F034-2). The agent's
 * chat beside it is T-045's, the calibration sample and suggested changes
 * T-052's, "Research the rest" under those CR-121's and "Start from a
 * template" T-046's. In tabs since CR-153: calibration and research first.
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
  TextLink,
} from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { t } from "../../../messages/index.ts";
import { AgentFill } from "../../../components/guide/agent-fill.tsx";
import { gt } from "../../../components/guide/messages.ts";
import { BackLink, PageHeader } from "../../../components/layout/page-header.tsx";
import { ArchiveControl } from "../../../components/archive-control.tsx";
import {
  ScreenPart,
  ScreenTabs,
  tabSearch,
  useOpenTab,
  type ScreenTab,
} from "../../../components/layout/screen-tabs.tsx";
import { pew } from "../components/messages.ts";
import { bodyOf, draftOf } from "../components/draft.ts";
import { PersonaEditor } from "../components/persona-editor.tsx";
import { PersonaView } from "../components/persona-view.tsx";
import { usePersonasStyles } from "../../../styles/screens/personas.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { Sharing } from "../components/sharing.tsx";
import { usePersona, usePersonaChanges, type Persona } from "../queries.ts";
import { CalibrationPanel } from "../../review/components/calibration/calibration-panel.tsx";
import { ResearchPanel } from "../../review/components/research/research-body.tsx";

const TAB_IDS = ["calibrate", "fits", "signals", "versions"] as const;
type TabId = (typeof TAB_IDS)[number];

const TABS: readonly [ScreenTab<TabId>, ...ScreenTab<TabId>[]] = [
  { id: "calibrate", label: pew("personas.tab.calibrate"), places: ["calibration"] },
  { id: "fits", label: pew("personas.tab.fits") },
  { id: "signals", label: pew("personas.tab.signals") },
  { id: "versions", label: pew("personas.tab.versions") },
];

/** For who may not change it: the whole persona to read, in one tab. */
const READ_TABS: readonly [ScreenTab<TabId>, ...ScreenTab<TabId>[]] = [
  TABS[0],
  ...TABS.slice(1).filter((tab) => tab.id !== "signals"),
];

export const Route = createFileRoute("/personas/$id/")({
  validateSearch: tabSearch(TAB_IDS),
  component: PersonaScreen,
});

function VersionPicker({
  persona,
  viewing,
  onPick,
}: {
  persona: Persona;
  viewing: number;
  onPick: (version: number | undefined) => void;
}) {
  const versions = Array.from({ length: persona.version }, (_, index) => persona.version - index);
  return (
    <Select
      value={String(viewing)}
      onValueChange={(value) => {
        const version = Number(value);
        onPick(version === persona.version ? undefined : version);
      }}
    >
      <SelectTrigger aria-label={pew("personas.versionPick")} className="ce-persona__version">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {versions.map((version) => (
          <SelectItem key={version} value={String(version)}>
            {version === persona.version
              ? pew("personas.versionCurrent", { version })
              : pew("personas.versionNumber", { version })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Subtitle({ persona }: { persona: Persona }) {
  const { offer, contentVersion: version } = persona;
  if (offer === null) return pew("personas.subtitleNoOffer", { version });
  return (
    <>
      {pew("personas.subtitleOffer")}{" "}
      <TextLink asChild>
        <Link to={APP_ROUTES.offer} params={{ id: offer.id }}>
          {offer.name ?? pew("personas.offerGone")}
        </Link>
      </TextLink>
      {pew("personas.subtitleVersion", { version })}
    </>
  );
}

/** The saved versions, read only (AC-F034-2): the current one first, any earlier one on asking. */
function Versions({ persona }: { persona: Persona }) {
  const [viewing, setViewing] = useState<number | undefined>(undefined);
  const older = usePersona(persona.id, viewing, viewing !== undefined);
  const shown = viewing === undefined ? persona : older.data;
  return (
    <>
      <div>
        <VersionPicker persona={persona} viewing={viewing ?? persona.version} onPick={setViewing} />
      </div>
      {viewing === undefined ? null : (
        <Notice
          title={pew("personas.olderTitle", { version: viewing })}
          actions={
            <Button
              onClick={() => {
                setViewing(undefined);
              }}
            >
              {pew("personas.olderBack", { version: persona.version })}
            </Button>
          }
        >
          {pew("personas.olderText", { version: persona.version })}
        </Notice>
      )}
      {shown !== undefined ? (
        <PersonaView persona={shown} />
      ) : older.isLoadingError ? (
        <ApiProblem area="personas" error={older.error} />
      ) : (
        <Loading shape="row" label={pew("personas.loading")} />
      )}
    </>
  );
}

/** Its parts as tabs (CR-153): what to do now first, then who fits and why, edited as one form. */
function PersonaTabs({ persona }: { persona: Persona }) {
  const { id } = persona;
  const navigate = Route.useNavigate();
  const mayEdit = useHolds(OFFERS_UPDATE) !== false;
  const tabs = mayEdit ? TABS : READ_TABS;
  const open = useOpenTab(tabs, Route.useSearch().tab);
  const changes = usePersonaChanges();
  const saved = usePersona(id, undefined);
  const [unsaved, setUnsaved] = useState(false);
  // The version being edited. A newer one a teammate saved waits while there is typing to lose.
  const [base, setBase] = useState(persona);
  if (persona.version > base.version && !unsaved) setBase(persona);
  const editing = open === "fits" || open === "signals";
  return (
    <>
      <ScreenTabs label={pew("personas.tabs")} tabs={tabs} open={open} />
      <ScreenPart shown={open === "calibrate"}>
        <CalibrationPanel personaId={id} unsaved={unsaved} />
        <ResearchPanel personaId={id} />
      </ScreenPart>
      <ScreenPart shown={editing}>
        {mayEdit ? null : (
          <>
            <Notice>{t("personas.forbidden")}</Notice>
            <PersonaView persona={persona} />
          </>
        )}
        {mayEdit ? (
          <PersonaEditor
            key={base.version}
            onDirty={setUnsaved}
            section={open === "signals" ? "signals" : "fits"}
            onProblemIn={(tab) => void navigate({ search: { tab }, resetScroll: false })}
            onDiscard={() => {
              changes.save.reset();
              void saved.refetch();
            }}
            initial={draftOf(base)}
            offer={base.offer}
            saveLabel={pew("personas.editor.save", { version: base.version + 1 })}
            saving={changes.save.isPending}
            error={changes.save.error}
            onSave={(draft) => {
              changes.save.mutate(
                { path: { id }, body: { ...bodyOf(draft), version: base.version } },
                {
                  onSuccess: (next) => {
                    setBase(next);
                    toast(pew("personas.editor.saved", { version: next.version }));
                  },
                },
              );
            }}
          />
        ) : null}
      </ScreenPart>
      <ScreenPart shown={open === "versions"}>
        <Versions key={persona.version} persona={persona} />
      </ScreenPart>
    </>
  );
}

function PersonaScreen() {
  usePersonasStyles();
  const { id } = Route.useParams();
  const current = usePersona(id, undefined);
  const changes = usePersonaChanges();
  const back = <Link to={APP_ROUTES.personas}>{pew("personas.back")}</Link>;
  if (current.data === undefined)
    return (
      <div className="ce-app-page">
        <BackLink>{back}</BackLink>
        {!current.isLoadingError ? (
          <Loading shape="page" label={pew("personas.loading")} />
        ) : (
          <ApiProblem area="personas" error={current.error} />
        )}
      </div>
    );
  const persona = current.data;
  return (
    <div className="ce-app-page">
      <PageHeader
        back={back}
        title={persona.name}
        text={<Subtitle persona={persona} />}
        actions={
          <>
            {persona.archivedAt === undefined ? (
              <AgentFill prompt={gt("for.personaEdit", { name: persona.name })} />
            ) : null}
            <ArchiveControl
              kind="persona"
              id={id}
              name={persona.name}
              archivedAt={persona.archivedAt}
            />
          </>
        }
      />
      <Sharing persona={persona} share={changes.share} />
      <PersonaTabs key={id} persona={persona} />
    </div>
  );
}
