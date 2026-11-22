/**
 * The companies table: the first page, then each further page the person
 * asked for with "Show more" (keyset pages from the API, newest first).
 */
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Button,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
} from "@ce/ui";
import { t, type MessageKey } from "../../../messages/index.ts";
import { useCompanyPage, type CompanySummary } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { formatDate } from "../../../lib/format.ts";

interface Page {
  readonly items: readonly CompanySummary[];
  readonly next: string | null;
}

const SOURCES: Readonly<Record<CompanySummary["source"], MessageKey>> = {
  csv: "companies.source.csvImport",
  domains: "companies.source.domainList",
  discovery: "companies.source.discovery",
};

function secondary(company: CompanySummary): string {
  return company.employees === null
    ? company.domain
    : t("companies.domainAndSize", { domain: company.domain, employees: company.employees });
}

function Rows({ items }: { items: readonly CompanySummary[] }) {
  return (
    <>
      {items.map((company) => (
        <TableRow key={company.id}>
          <TableCell>
            <TextLink asChild size="label">
              <Link to="/companies/$id" params={{ id: company.id }}>
                {company.name ?? company.domain}
              </Link>
            </TextLink>
            <span className="ce-companies__secondary ui-small">{secondary(company)}</span>
          </TableCell>
          <TableCell>
            {company.status === "new" ? (
              <StatusChip>{t("companies.status.new")}</StatusChip>
            ) : (
              <StatusChip>{company.status}</StatusChip>
            )}
          </TableCell>
          <TableCell>{company.people}</TableCell>
          <TableCell>{t(SOURCES[company.source])}</TableCell>
          <TableCell>{formatDate(company.addedAt)}</TableCell>
        </TableRow>
      ))}
    </>
  );
}

/** The pages after the first that the person asked for, in order. */
function useLaterPages(archived: boolean) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [pages, setPages] = useState<readonly (Page & { cursor: string })[]>([]);
  const next = useCompanyPage(cursor, cursor !== null, archived);
  useEffect(() => {
    if (cursor === null || next.data === undefined) return;
    const { data } = next;
    setPages((loaded) =>
      loaded.some((page) => page.cursor === cursor) ? loaded : [...loaded, { ...data, cursor }],
    );
  }, [cursor, next.data]);
  return { pages, loading: next.isFetching, error: next.error, load: setCursor };
}

export function CompanyRows({ first, archived }: { first: Page; archived: boolean }) {
  const later = useLaterPages(archived);
  const lastPage = later.pages.at(-1);
  const next = lastPage === undefined ? first.next : lastPage.next;
  return (
    <>
      <Table>
        <TableCaption>{t("companies.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("companies.column.company")}</TableHead>
            <TableHead>{t("companies.column.status")}</TableHead>
            <TableHead>{t("companies.column.people")}</TableHead>
            <TableHead>{t("companies.column.source")}</TableHead>
            <TableHead>{t("companies.column.added")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <Rows items={first.items} />
          {later.pages.map((page) => (
            <Rows key={page.cursor} items={page.items} />
          ))}
        </TableBody>
      </Table>
      <ApiProblem area="companies" error={later.error} />
      {next === null ? null : (
        <div className="ce-companies__more">
          <Button
            disabled={later.loading}
            onClick={() => {
              later.load(next);
            }}
          >
            {t("companies.more")}
          </Button>
        </div>
      )}
    </>
  );
}
