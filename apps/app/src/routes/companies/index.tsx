/**
 * `/companies` (F-036 screens: Companies; T-047): the workspace's
 * companies, newest first, each with its domain and team size, its status,
 * how many people are known there, where it came from and when it was
 * added (design/screens/Companies.dc.html), and the way to import more.
 * Fit, research and campaigns join the table with the tasks that bring
 * them (T-048 to T-053).
 */
import { Button, EmptyState, Skeleton } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { useState } from "react";
import { ShowArchived } from "../../components/archive-control.tsx";
import { cow } from "./components/messages.ts";
import { CompanyRows } from "./components/company-rows.tsx";
import { useCompaniesStyles } from "./components/companies-styles.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { useCompanyPage } from "./queries.ts";

export const Route = createFileRoute("/companies/")({
  component: CompaniesScreen,
});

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
  const first = useCompanyPage(null, true, archived);
  let body;
  if (first.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={cow("companies.loading")} />;
  else if (first.isError) body = <ApiProblem area="companies" error={first.error} />;
  else if (first.data.items.length === 0)
    body = (
      <EmptyState
        title={cow("companies.emptyTitle")}
        text={cow("companies.emptyText")}
        action={<ImportButton />}
      />
    );
  else body = <CompanyRows key={String(archived)} first={first.data} archived={archived} />;
  return (
    <div className="ce-app-page">
      <PageHeader
        title={cow("companies.title")}
        text={cow("companies.text")}
        actions={<ImportButton />}
      />
      <ShowArchived archived={archived} onChange={setArchived} />
      {body}
    </div>
  );
}
