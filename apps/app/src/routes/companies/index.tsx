/**
 * `/companies` (F-036 screens: Companies; T-047): the workspace's
 * companies, newest first, each with its domain and team size, its status,
 * how many people are known there, where it came from and when it was
 * added (design/screens/Companies.dc.html), the way to import more, and a
 * link to the companies fit scoring rejected (CR-139).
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
import { useCompanyPage } from "./queries.ts";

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
  if (first.isPending) body = <Loading shape="list" label={cow("companies.loading")} />;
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
        actions={
          <>
            <RejectedLink />
            <ImportButton />
          </>
        }
      />
      <ShowArchived archived={archived} onChange={setArchived} />
      {body}
    </div>
  );
}
