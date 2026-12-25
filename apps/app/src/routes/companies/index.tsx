/**
 * `/companies` (F-036 screens: Companies; T-047): the workspace's
 * companies, newest first, each with its domain and team size, its status,
 * how many people are known there, where it came from and when it was
 * added (design/screens/Companies.dc.html), the way to import more, and a
 * link to the companies fit scoring rejected (CR-139), a filter by the site
 * signals their latest research saw or did not see (CR-141), and a search by
 * name or domain (CR-176).
 * Fit, research and campaigns join the table with the tasks that bring
 * them (T-048 to T-053).
 */
import { Button, EmptyState, Loading } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { useState } from "react";
import { ShowArchived } from "../../components/archive-control.tsx";
import { cow } from "./components/messages.ts";
import { rjw } from "./rejected/components/messages.ts";
import { CompanyRows } from "./components/company-rows.tsx";
import { useCompaniesStyles } from "../../styles/screens/companies.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { CompanySearch } from "./components/company-search.tsx";
import { SignalFilter } from "./components/signal-filter.tsx";
import { ANY_SIGNAL, useCompanyPage, type SignalChoice } from "./queries.ts";

export const Route = createFileRoute("/companies/")({
  component: CompaniesScreen,
});

function RejectedLink() {
  return (
    <Button asChild>
      <Link to="/companies/rejected">{rjw("rejected.link")}</Link>
    </Button>
  );
}

function FindButton() {
  return (
    <Button asChild>
      <Link to="/companies/find">{cow("companies.findAction")}</Link>
    </Button>
  );
}

function ImportButton() {
  return (
    <Button asChild variant="primary">
      <Link to="/companies/import">{cow("companies.importAction")}</Link>
    </Button>
  );
}

function CompaniesScreen() {
  useCompaniesStyles();
  const [archived, setArchived] = useState(false);
  const [signals, setSignals] = useState<SignalChoice>(ANY_SIGNAL);
  const [search, setSearch] = useState("");
  const filtered = signals.signal !== null || signals.withoutSignal !== null;
  const first = useCompanyPage(null, true, archived, signals, search);
  let body;
  if (first.isPending) body = <Loading shape="list" label={cow("companies.loading")} />;
  else if (first.isError) body = <ApiProblem area="companies" error={first.error} />;
  else if (first.data.items.length === 0 && search !== "")
    body = (
      <EmptyState
        title={cow("companies.search.emptyTitle", { search })}
        text={cow("companies.search.emptyText")}
      />
    );
  else if (first.data.items.length === 0 && filtered)
    body = (
      <EmptyState
        title={cow("companies.signals.emptyTitle")}
        text={cow("companies.signals.emptyText")}
      />
    );
  else if (first.data.items.length === 0)
    body = (
      <EmptyState
        title={cow("companies.emptyTitle")}
        text={cow("companies.emptyText")}
        action={
          <>
            <FindButton />
            <ImportButton />
          </>
        }
      />
    );
  else
    body = (
      <CompanyRows
        key={`${String(archived)}:${signals.signal ?? ""}:${signals.withoutSignal ?? ""}:${search}`}
        first={first.data}
        archived={archived}
        signals={signals}
        search={search}
      />
    );
  return (
    <div className="ce-app-page">
      <PageHeader
        title={cow("companies.title")}
        text={cow("companies.text")}
        actions={
          <>
            <RejectedLink />
            <FindButton />
            <ImportButton />
          </>
        }
      />
      <div className="ce-companies__filters">
        <CompanySearch onSearch={setSearch} />
        <SignalFilter value={signals} onChange={setSignals} />
        <ShowArchived archived={archived} onChange={setArchived} />
      </div>
      {body}
    </div>
  );
}
