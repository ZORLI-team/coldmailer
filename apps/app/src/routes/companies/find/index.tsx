/**
 * `/companies/find` (CR-195): find companies in the built-in list by kind of
 * business and place, and add the ones picked. They go through the normal
 * import, so do-not-contact domains and companies already here are left out.
 * Without a list on this instance, it says so and leads to the import.
 */
import { Button, Loading, Notice } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { t } from "../../../messages/index.ts";
import { APP_ROUTES } from "@ce/core/app-routes";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useCompaniesStyles } from "../../../styles/screens/companies.ts";
import { cow } from "../components/messages.ts";
import { fcw } from "./components/messages.ts";
import { Results } from "./components/results.tsx";
import { SearchForm } from "./components/search-form.tsx";
import { useDirectory, type Search } from "./queries.ts";

export const Route = createFileRoute("/companies/find/")({
  component: FindCompaniesScreen,
});

function FindCompaniesScreen() {
  useCompaniesStyles();
  const directory = useDirectory();
  const [search, setSearch] = useState<Search | null>(null);
  const mayAdd = useHolds(CAMPAIGNS_LAUNCH);
  let body;
  if (directory.isPending) body = <Loading shape="list" label={fcw("find.loading")} />;
  else if (directory.isLoadingError) body = <ApiProblem area="companies" error={directory.error} />;
  else if (mayAdd === false) body = <Notice>{t("companies.forbidden")}</Notice>;
  else if (!directory.data.ready)
    body = (
      <>
        <Notice title={fcw("find.offTitle")} role="status">
          {fcw("find.offText")}
        </Notice>
        <div className="ce-app-form__actions">
          <Button asChild variant="primary">
            <Link to={APP_ROUTES.importCompanies}>{fcw("find.offImport")}</Link>
          </Button>
        </div>
      </>
    );
  else
    body = (
      <>
        <SearchForm
          countries={directory.data.countries}
          sizes={directory.data.sizes}
          onSearch={setSearch}
        />
        {search === null ? null : <Results key={JSON.stringify(search)} search={search} />}
        <p className="ce-find__source ui-small">
          {fcw("find.source", {
            attribution: directory.data.attribution ?? "",
            release: directory.data.release ?? "",
          })}{" "}
          {fcw(directory.data.sizes.length > 0 ? "find.sourceSizes" : "find.sourceNoSizes")}
        </p>
      </>
    );
  return (
    <div className="ce-app-page">
      <PageHeader
        back={<Link to={APP_ROUTES.companies}>{cow("companies.back")}</Link>}
        title={fcw("find.title")}
        text={fcw("find.text")}
      />
      <div className="ce-import">{body}</div>
    </div>
  );
}
