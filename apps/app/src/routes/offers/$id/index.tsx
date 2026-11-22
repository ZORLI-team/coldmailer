/**
 * `/offers/$id` (F-033 screens: Offer editor; T-043): one offer, edited
 * into a new version (AC-F033-1) by hand or from the agent's draft of the
 * product page (AC-F033-2); earlier versions read only; and its approved
 * answers (AC-F033-3), which reply drafts may cite.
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
import { Answers } from "../components/answers.tsx";
import { bodyOf, draftOf } from "../components/draft.ts";
import { OfferEditor } from "../components/offer-editor.tsx";
import { OfferView } from "../components/offer-view.tsx";
import "../components/offers.css";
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
      <SelectTrigger aria-label={t("offers.versionPick")} className="ce-offer__version">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {versions.map((version) => (
          <SelectItem key={version} value={String(version)}>
            {version === offer.version
              ? t("offers.versionCurrent", { version })
              : t("offers.versionNumber", { version })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function OfferScreen() {
  const { id } = Route.useParams();
  const [viewing, setViewing] = useState<number | undefined>(undefined);
  const current = useOffer(id, undefined);
  const older = useOffer(id, viewing, viewing !== undefined);
  const changes = useOfferChanges();

  const back = <Link to="/offers">{t("offers.back")}</Link>;
  let body;
  if (current.isPending)
    body = <Skeleton className="ce-app-skeleton--title" aria-label={t("offers.loading")} />;
  else if (current.isError) body = <ApiProblem area="offers" error={current.error} />;
  else {
    const offer = current.data;
    const shown = viewing === undefined ? offer : older.data;
    const answers = <Answers offer={offer} changes={changes} readOnly={viewing !== undefined} />;
    body = (
      <>
<<<<<<< HEAD
        <div className="ce-offer__head">
          <div className="ce-offer__title">
            <h1 className="ui-display">{offer.name}</h1>
            <p className="ui-body">
              {t(offer.usedForDrafts ? "offers.subtitleUsed" : "offers.subtitle", {
                version: offer.version,
              })}
            </p>
          </div>
          <VersionPicker offer={shown ?? offer} onPick={setViewing} />
          <ArchiveControl kind="offer" id={id} name={offer.name} archivedAt={offer.archivedAt} />
        </div>
=======
        <PageHeader
          back={back}
          title={offer.name}
          text={t(offer.usedForDrafts ? "offers.subtitleUsed" : "offers.subtitle", {
            version: offer.version,
          })}
          actions={<VersionPicker offer={shown ?? offer} onPick={setViewing} />}
        />
>>>>>>> origin/claude/cool-allen-j9wuhm
        {viewing === undefined ? (
          <OfferEditor
            key={offer.version}
            initial={draftOf(offer)}
            saveLabel={t("offers.editor.save", { version: offer.version + 1 })}
            saving={changes.save.isPending}
            error={changes.save.error}
            agent={changes.draft}
            onSave={(draft) => {
              changes.save.mutate(
                { path: { id }, body: { ...bodyOf(draft), version: offer.version } },
                {
                  onSuccess: (next) => {
                    toast(t("offers.editor.saved", { version: next.version }));
                  },
                },
              );
            }}
            aside={answers}
          />
        ) : (
          <>
            <Notice
              title={t("offers.olderTitle", { version: viewing })}
              actions={
                <Button
                  onClick={() => {
                    setViewing(undefined);
                  }}
                >
                  {t("offers.olderBack", { version: offer.version })}
                </Button>
              }
            >
              {t("offers.olderText", { version: offer.version })}
            </Notice>
            {older.isPending ? (
              <Skeleton className="ce-app-skeleton--row" aria-label={t("offers.loading")} />
            ) : older.isError ? (
              <ApiProblem area="offers" error={older.error} />
            ) : (
              <div className="ce-offer__layout">
                <OfferView offer={older.data} />
                <div className="ce-offer__aside">{answers}</div>
              </div>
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
