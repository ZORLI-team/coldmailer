/**
 * `/companies/rejected` (F-038 AC-F038-3, CR-139): the companies fit
 * scoring rejected for a persona, newest first, each with its score or the
 * rule that ruled it out and the reason, and a way to move one back.
 */
import { EmptyState, Loading } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ListPage } from "../../../components/layout/list-page.tsx";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useCompaniesStyles } from "../../../styles/screens/companies.ts";
import { cow } from "../components/messages.ts";
import { rjw } from "./components/messages.ts";
import { RejectedRows } from "./components/rejected-rows.tsx";
import { useRejectedPage } from "./queries.ts";

export const Route = createFileRoute("/companies/rejected/")({
  component: RejectedScreen,
});

function RejectedScreen() {
  useCompaniesStyles();
  const first = useRejectedPage(null);
  let body;
  if (first.isPending) body = <Loading shape="list" label={rjw("rejected.loading")} />;
  else if (first.isLoadingError) body = <ApiProblem area="companies" error={first.error} />;
  else if (first.data.items.length === 0)
    body = <EmptyState title={rjw("rejected.emptyTitle")} text={rjw("rejected.emptyText")} />;
  else body = <RejectedRows first={first.data} />;
  return (
    <ListPage>
      <PageHeader
        title={rjw("rejected.title")}
        text={rjw("rejected.text")}
        back={<Link to={APP_ROUTES.companies}>{cow("companies.back")}</Link>}
      />
      {body}
    </ListPage>
  );
}
