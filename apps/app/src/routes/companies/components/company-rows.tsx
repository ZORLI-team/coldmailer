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
import { cow, type CompaniesWord } from "./messages.ts";
import { siteSignalOf } from "@ce/core/site-signals";
import { SignalChips } from "./site-signals.tsx";
import { ANY_SIGNAL, useCompanyPage, type CompanySummary, type SignalChoice } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { formatDate } from "../../../lib/format.ts";

interface Page {
  readonly items: readonly CompanySummary[];
  readonly next: string | null;
}

const SOURCES: Readonly<Record<CompanySummary["source"], CompaniesWord>> = {
  csv: "companies.source.csvImport",
  domains: "companies.source.domainList",
  discovery: "companies.source.discovery",
  mail: "companies.source.mail",
};

function secondary(company: CompanySummary): string {
  return company.employees === null
    ? company.domain
    : cow("companies.domainAndSize", { domain: company.domain, employees: company.employees });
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
              <StatusChip>{cow("companies.status.new")}</StatusChip>
            ) : (
              <StatusChip>{company.status}</StatusChip>
            )}
          </TableCell>
          <TableCell>
            <SignalChips
              labels={(company.signals ?? []).map((code) => siteSignalOf(code)?.label ?? code)}
            />
          </TableCell>
          <TableCell>{company.people}</TableCell>
          <TableCell>{cow(SOURCES[company.source])}</TableCell>
          <TableCell>{formatDate(company.addedAt)}</TableCell>
        </TableRow>
      ))}
    </>
  );
}

/** The pages after the first that the person asked for, in order. */
function useLaterPages(archived: boolean, signals: SignalChoice) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [pages, setPages] = useState<readonly (Page & { cursor: string })[]>([]);
  const next = useCompanyPage(cursor, cursor !== null, archived, signals);
  useEffect(() => {
    if (cursor === null || next.data === undefined) return;
    const { data } = next;
    setPages((loaded) =>
      loaded.some((page) => page.cursor === cursor) ? loaded : [...loaded, { ...data, cursor }],
    );
  }, [cursor, next.data]);
  return { pages, loading: next.isFetching, error: next.error, load: setCursor };
}

export function CompanyRows({
  first,
  archived,
  signals = ANY_SIGNAL,
}: {
  first: Page;
  archived: boolean;
  signals?: SignalChoice;
}) {
  const later = useLaterPages(archived, signals);
  const lastPage = later.pages.at(-1);
  const next = lastPage === undefined ? first.next : lastPage.next;
  return (
    <>
      <Table>
        <TableCaption>{cow("companies.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{cow("companies.column.company")}</TableHead>
            <TableHead>{cow("companies.column.status")}</TableHead>
            <TableHead>{cow("companies.column.signals")}</TableHead>
            <TableHead>{cow("companies.column.people")}</TableHead>
            <TableHead>{cow("companies.column.source")}</TableHead>
            <TableHead>{cow("companies.column.added")}</TableHead>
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
            {cow("companies.more")}
          </Button>
        </div>
      )}
    </>
  );
}
