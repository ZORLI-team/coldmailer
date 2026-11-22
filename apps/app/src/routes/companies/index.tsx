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
import { t } from "../../messages/index.ts";
import { CompanyRows } from "./components/company-rows.tsx";
import "./components/companies.css";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { useCompanyPage } from "./queries.ts";

export const Route = createFileRoute("/companies/")({
  component: CompaniesScreen,
});

function ImportButton() {
  return (
    <Button asChild variant="primary">
      <Link to="/companies/import">{t("companies.importAction")}</Link>
    </Button>
  );
}

function CompaniesScreen() {
  const first = useCompanyPage(null);
  let body;
  if (first.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("companies.loading")} />;
  else if (first.isError) body = <ApiProblem area="companies" error={first.error} />;
  else if (first.data.items.length === 0)
    body = (
      <EmptyState
        title={t("companies.emptyTitle")}
        text={t("companies.emptyText")}
        action={<ImportButton />}
      />
    );
  else body = <CompanyRows first={first.data} />;
  return (
    <div className="ce-app-page">
      <div className="ce-companies__head">
        <div className="ce-companies__title">
          <h1 className="ui-display">{t("companies.title")}</h1>
          <p className="ui-body">{t("companies.text")}</p>
        </div>
        <div className="ce-app-form__actions">
          <ImportButton />
        </div>
      </div>
      {body}
    </div>
  );
}
