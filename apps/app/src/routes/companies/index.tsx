/**
 * `/companies` (F-036 screens: Companies; T-047): the workspace's
 * companies, newest first, each with its domain and team size, where it stands and why (CR-204),
 * how many people are known there, where it came from and when it was
 * added (design/screens/Companies.dc.html), the way to import more, and a
 * link to the companies fit scoring rejected (CR-139), a filter by the site
 * signals their latest research saw or did not see (CR-141), one by a saved
 * detail (CR-261), and a search by name or domain (CR-176).
 * The stages are filters with their counts, in the address, so Home links
 * to one.
 */
import { Button, EmptyState, Loading, Notice } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useHolds } from "../../lib/access.ts";
import { AttributeFilter } from "../../components/attributes/attribute-filter.tsx";
import { ANY_ATTRIBUTE, attributeQueryOf } from "../../components/attributes/filter-choice.ts";
import { ListPage, ListToolbar } from "../../components/layout/list-page.tsx";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { useState } from "react";
import { NothingArchived, ShowArchived } from "../../components/archive-control.tsx";
import { cow } from "./components/messages.ts";
import { rjw } from "./rejected/components/messages.ts";
import { CompanyRows } from "./components/company-rows.tsx";
import { useCompaniesStyles } from "../../styles/screens/companies.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { CompanySearch } from "./components/company-search.tsx";
import { SignalFilter } from "./components/signal-filter.tsx";
import { usePlaceCounts } from "../../components/places/queries.ts";
import { StagePills } from "../../components/places/stage-pills.tsx";
import { COMPANY_STAGES, companyStage, everyone } from "../../components/places/stages.ts";
import { parseCompaniesSearch } from "./components/search-params.ts";
import { ANY_SIGNAL, useCompanyPages, type SignalChoice } from "./queries.ts";

export const Route = createFileRoute("/companies/")({
  validateSearch: parseCompaniesSearch,
  component: CompaniesScreen,
});

function RejectedLink() {
  return (
    <Button asChild>
      <Link to={APP_ROUTES.rejectedCompanies}>{rjw("rejected.link")}</Link>
    </Button>
  );
}

function FindButton() {
  return (
    <Button asChild>
      <Link to={APP_ROUTES.findCompanies}>{cow("companies.findAction")}</Link>
    </Button>
  );
}

function ImportButton() {
  return (
    <Button asChild variant="primary">
      <Link to={APP_ROUTES.importCompanies}>{cow("companies.importAction")}</Link>
    </Button>
  );
}

function CompaniesScreen() {
  useCompaniesStyles();
  const { stage: chosenStage, import: importId } = Route.useSearch();
  const mayAdd = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const navigate = useNavigate();
  const counts = usePlaceCounts().data?.companies;
  const [archived, setArchived] = useState(false);
  // The archived list has no stages, so the one in the address waits.
  const stage = archived ? undefined : chosenStage;
  const [signals, setSignals] = useState<SignalChoice>(ANY_SIGNAL);
  const [search, setSearch] = useState("");
  const [saved, setSaved] = useState(ANY_ATTRIBUTE);
  const detailed = saved.attribute !== null;
  const filtered = signals.signal !== null || signals.withoutSignal !== null;
  const pages = useCompanyPages({ archived, signals, search, saved, stage, importId });
  const none = pages.items.length === 0;
  // Only the stages have counts, and nothing else may narrow the list then.
  const counted =
    counts !== undefined &&
    !archived &&
    !filtered &&
    !detailed &&
    search === "" &&
    importId === undefined;
  const total = !counted ? undefined : stage === undefined ? everyone(counts) : counts[stage];
  let body;
  if (pages.isPending) body = <Loading shape="list" label={cow("companies.loading")} />;
  else if (pages.data === undefined) body = <ApiProblem area="companies" error={pages.error} />;
  else if (none && search !== "")
    body = (
      <EmptyState
        title={cow("companies.search.emptyTitle", { search })}
        text={cow("companies.search.emptyText")}
      />
    );
  else if (none && detailed)
    body = (
      <EmptyState
        title={cow("companies.saved.emptyTitle")}
        text={cow("companies.saved.emptyText")}
      />
    );
  else if (none && importId !== undefined && !archived)
    body = (
      <EmptyState
        title={cow("companies.byImport.emptyTitle")}
        text={cow("companies.byImport.emptyText")}
      />
    );
  else if (none && stage !== undefined)
    body = (
      <EmptyState
        title={cow("companies.stages.emptyTitle", { stage: companyStage(stage) })}
        text={cow("companies.stages.emptyText")}
      />
    );
  else if (none && filtered)
    body = (
      <EmptyState
        title={cow("companies.signals.emptyTitle")}
        text={cow("companies.signals.emptyText")}
      />
    );
  else if (none && archived) body = <NothingArchived />;
  else if (none)
    body = (
      <EmptyState
        title={cow("companies.emptyTitle")}
        text={cow("companies.emptyText")}
        action={
          mayAdd ? (
            <div className="ce-app-empty-actions">
              <FindButton />
              <ImportButton />
            </div>
          ) : undefined
        }
      />
    );
  else
    body = (
      <CompanyRows
        key={`${String(archived)}:${signals.signal ?? ""}:${signals.withoutSignal ?? ""}:${search}:${stage ?? ""}:${importId ?? ""}:${JSON.stringify(attributeQueryOf(saved))}`}
        pages={pages}
        archived={archived}
        total={total}
      />
    );
  return (
    <ListPage>
      <PageHeader
        title={cow("companies.title")}
        text={cow("companies.text")}
        actions={
          <>
            <RejectedLink />
            {mayAdd ? (
              <>
                <FindButton />
                <ImportButton />
              </>
            ) : null}
          </>
        }
      />
      <ListToolbar>
        {archived ? null : (
          <StagePills
            label={cow("companies.stages")}
            all={cow("companies.stages.all")}
            stages={COMPANY_STAGES}
            nameOf={companyStage}
            counts={counts}
            chosen={stage}
            onChoose={(chosen) => {
              void navigate({
                to: APP_ROUTES.companies,
                search: { stage: chosen, import: importId },
              });
            }}
          />
        )}
        <div className="ce-companies__filters">
          <CompanySearch onSearch={setSearch} />
          <SignalFilter value={signals} onChange={setSignals} />
          <AttributeFilter target="company" value={saved} onChange={setSaved} />
          <ShowArchived archived={archived} onChange={setArchived} />
        </div>
      </ListToolbar>
      {importId === undefined ? null : (
        <Notice
          title={cow("companies.byImport")}
          actions={
            <Button asChild>
              <Link to={APP_ROUTES.companies}>{cow("companies.byImport.all")}</Link>
            </Button>
          }
        />
      )}
      {body}
    </ListPage>
  );
}
