/**
 * `/companies/$id` (F-036; T-047): one company, with what its import named
 * (domain, team size, industry, location) and the people known there, each
 * with their title, address and time zone. Research, fit and campaigns join
 * it with the tasks that bring them (T-048 to T-053).
 */
import { TextLink } from "@ce/ui";
import {
  EmptyState,
  Skeleton,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
<<<<<<< HEAD
import { ArchiveControl } from "../../../components/archive-control.tsx";
=======
import { BackLink, PageHeader } from "../../../components/layout/page-header.tsx";
>>>>>>> origin/claude/cool-allen-j9wuhm
import { t } from "../../../messages/index.ts";
import "../components/companies.css";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useCompany, type Company } from "../queries.ts";

export const Route = createFileRoute("/companies/$id/")({
  component: CompanyScreen,
});

function facts(company: Company): string {
  return [
    company.domain,
    company.employees === null ? null : t("companies.size", { employees: company.employees }),
    company.industry,
    company.location,
  ]
    .filter((part): part is string => part !== null)
    .join(", ");
}

function People({ company }: { company: Company }) {
  if (company.people.length === 0)
    return (
      <EmptyState title={t("companies.people.emptyTitle")} text={t("companies.people.emptyText")} />
    );
  return (
    <Table>
      <TableCaption>{t("companies.people.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("companies.people.name")}</TableHead>
          <TableHead>{t("companies.people.email")}</TableHead>
          <TableHead>{t("companies.people.timeZone")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {company.people.map((person) => (
          <TableRow key={person.id}>
            <TableCell>
              <span className="ui-label">{person.name ?? t("companies.people.noName")}</span>
              {person.title === null ? null : (
                <span className="ce-companies__secondary ui-small">{person.title}</span>
              )}
            </TableCell>
            <TableCell>
              {person.email === null ? (
                t("companies.people.noEmail")
              ) : (
                <TextLink href={`mailto:${person.email}`}>{person.email}</TextLink>
              )}
            </TableCell>
            <TableCell>{person.timeZone ?? t("companies.people.noTimeZone")}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function CompanyScreen() {
  const { id } = Route.useParams();
  const company = useCompany(id);
  const back = <Link to="/companies">{t("companies.back")}</Link>;
  let body;
  if (company.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("companies.loadingOne")} />;
  else if (company.isError) body = <ApiProblem area="companies" error={company.error} />;
  else
    body = (
      <>
        <PageHeader
          back={back}
          title={company.data.name ?? company.data.domain}
          text={facts(company.data)}
          actions={
            <StatusChip>
              {company.data.status === "new" ? t("companies.status.new") : company.data.status}
            </StatusChip>
<<<<<<< HEAD
          </p>
          <ArchiveControl
            kind="company"
            id={id}
            name={company.data.name ?? company.data.domain}
            archivedAt={company.data.archivedAt}
          />
        </div>
=======
          }
        />
>>>>>>> origin/claude/cool-allen-j9wuhm
        <h2 className="ui-heading">{t("companies.people.title")}</h2>
        <People company={company.data} />
      </>
    );
  return (
    <div className="ce-app-page">
      {company.isSuccess ? null : <BackLink>{back}</BackLink>}
      {body}
    </div>
  );
}
