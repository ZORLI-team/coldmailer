/**
 * `/offers/$id` (F-033 screens: Offer editor; T-043): one offer, edited
 * into a new version (AC-F033-1) by hand or from the agent's draft of the
 * product page (AC-F033-2); earlier versions read only; and its approved
 * answers (AC-F033-3), which reply drafts may cite.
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
import { ofw } from "../components/messages.ts";
import { Answers } from "../components/answers.tsx";
import { bodyOf, draftOf } from "../components/draft.ts";
import { OfferEditor } from "../components/offer-editor.tsx";
import { OfferView } from "../components/offer-view.tsx";
import { useOffersStyles } from "../../../styles/screens/offers.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useOffer, useOfferChanges, type Offer } from "../queries.ts";

export const Route = createFileRoute("/offers/$id/")({
  component: OfferScreen,
});

function VersionPicker({
  offer,
  onPick,
}: {
  offer: Offer;
  onPick: (version: number | undefined) => void;
}) {
  const versions = Array.from({ length: offer.version }, (_, index) => offer.version - index);
  return (
    <Select
      value={String(offer.contentVersion)}
      onValueChange={(value) => {
        const version = Number(value);
        onPick(version === offer.version ? undefined : version);
      }}
    >
      <SelectTrigger aria-label={ofw("offers.versionPick")} className="ce-offer__version">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {versions.map((version) => (
          <SelectItem key={version} value={String(version)}>
            {version === offer.version
              ? ofw("offers.versionCurrent", { version })
              : ofw("offers.versionNumber", { version })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface OfferBodyProps {
  offer: Offer;
  back: ReactNode;
  /** Reads the latest saved version again. */
  onDiscard: () => void;
}

/** The offer: its latest version edited, or an earlier one read, beside its approved answers. */
function OfferBody({ offer, back, onDiscard }: OfferBodyProps) {
  const { id } = offer;
  const [viewing, setViewing] = useState<number | undefined>(undefined);
  const older = useOffer(id, viewing, viewing !== undefined);
  const changes = useOfferChanges();
  const { base, setBase, setUnsaved } = useEditingBase(offer);
  const shown = viewing === undefined ? offer : older.data;
  return (
    <>
      <PageHeader
        back={back}
        title={offer.name}
        text={ofw(offer.usedForDrafts ? "offers.subtitleUsed" : "offers.subtitle", {
          version: offer.version,
        })}
        actions={
          <>
            {offer.archivedAt === undefined ? (
              <AgentFill prompt={gt("for.offerEdit", { name: offer.name })} />
            ) : null}
            <VersionPicker offer={shown ?? offer} onPick={setViewing} />
            <ArchiveControl kind="offer" id={id} name={offer.name} archivedAt={offer.archivedAt} />
          </>
        }
      />
      {/* Kept while an earlier version is read, so typing is not lost (CR-226). */}
      <ScreenPart shown={viewing === undefined}>
        <OfferEditor
          key={base.version}
          onDirty={setUnsaved}
          onDiscard={() => {
            changes.save.reset();
            onDiscard();
          }}
          initial={draftOf(base)}
          saveLabel={ofw("offers.editor.save", { version: base.version + 1 })}
          saving={changes.save.isPending}
          error={changes.save.error}
          onSave={(draft) => {
            changes.save.mutate(
              { path: { id }, body: { ...bodyOf(draft), version: base.version } },
              {
                onSuccess: (next) => {
                  setBase(next);
                  toast(
                    ofw(next.usedForDrafts ? "offers.editor.savedUsed" : "offers.editor.saved", {
                      version: next.version,
                    }),
                  );
                },
              },
            );
          }}
          aside={<Answers offer={offer} changes={changes} readOnly={false} />}
        />
      </ScreenPart>
      {viewing === undefined ? null : (
        <>
          <Notice
            title={ofw("offers.olderTitle", { version: viewing })}
            actions={
              <Button
                onClick={() => {
                  setViewing(undefined);
                }}
              >
                {ofw("offers.olderBack", { version: offer.version })}
              </Button>
            }
          >
            {ofw("offers.olderText", { version: offer.version })}
          </Notice>
          {older.isPending ? (
            <Loading shape="row" label={ofw("offers.loading")} />
          ) : older.isLoadingError ? (
            <ApiProblem area="offers" error={older.error} />
          ) : (
            <div className="ce-offer__layout">
              <OfferView offer={older.data} />
              <div className="ce-offer__aside">
                <Answers offer={offer} changes={changes} readOnly />
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

function OfferScreen() {
  useOffersStyles();
  const { id } = Route.useParams();
  const current = useOffer(id, undefined);
  const back = <Link to={APP_ROUTES.offers}>{ofw("offers.back")}</Link>;
  return (
    <div className="ce-app-page">
      {current.data !== undefined ? (
        <OfferBody
          key={id}
          offer={current.data}
          back={back}
          onDiscard={() => void current.refetch()}
        />
      ) : (
        <>
          <BackLink>{back}</BackLink>
          {current.isLoadingError ? (
            <ApiProblem area="offers" error={current.error} />
          ) : (
            <Loading shape="page" label={ofw("offers.loading")} />
          )}
        </>
      )}
    </div>
  );
}
