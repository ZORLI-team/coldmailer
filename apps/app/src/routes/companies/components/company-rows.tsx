/**
 * The companies table: the first page, then each further page the person
 * asked for with "Show more" (keyset pages from the API, newest first).
 */
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
} from "@ce/ui";
import { APP_ROUTES } from "@ce/core/app-routes";
import { cow, type CompaniesWord } from "./messages.ts";
import { SignalChips } from "./site-signals.tsx";
import { signalLabel } from "../../../components/site-signals/labels.ts";
import { ANY_SIGNAL, useCompanyPage, type CompanySummary, type SignalChoice } from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { formatDate } from "../../../lib/format.ts";
import { CompanyPlaceLine } from "../../../components/places/company-place.tsx";
import type { CompanyStage } from "../../../components/places/stages.ts";

interface Page {
  readonly items: readonly CompanySummary[];
  readonly nextCursor: string | null;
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
              <Link to={APP_ROUTES.company} params={{ id: company.id }}>
                {company.name ?? company.domain}
              </Link>
            </TextLink>
            <span className="ce-companies__secondary ui-small">{secondary(company)}</span>
          </TableCell>
          <TableCell>
            <CompanyPlaceLine place={company.place} />
          </TableCell>
          <TableCell>{company.people}</TableCell>
          <TableCell>{cow(SOURCES[company.source])}</TableCell>
          <TableCell>{formatDate(company.addedAt)}</TableCell>
          <TableCell>
            <SignalChips
              labels={[
                ...company.signals.map(signalLabel),
                ...company.ownSignals.map((each) => each.name),
              ]}
            />
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

/** The pages after the first that the person asked for, in order. */
function useLaterPages(
  archived: boolean,
  signals: SignalChoice,
  search: string,
  stage: CompanyStage | undefined,
) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [pages, setPages] = useState<readonly (Page & { cursor: string })[]>([]);
  const next = useCompanyPage(cursor, cursor !== null, archived, signals, search, stage);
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
  search = "",
  stage,
}: {
  first: Page;
  archived: boolean;
  signals?: SignalChoice;
  search?: string;
  stage?: CompanyStage | undefined;
}) {
  const later = useLaterPages(archived, signals, search, stage);
  const lastPage = later.pages.at(-1);
  const next = lastPage === undefined ? first.nextCursor : lastPage.nextCursor;
  return (
    <>
      <Table>
        <TableCaption>{cow("companies.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{cow("companies.column.company")}</TableHead>
            <TableHead>{cow("companies.column.status")}</TableHead>
            <TableHead>{cow("companies.column.people")}</TableHead>
            <TableHead>{cow("companies.column.source")}</TableHead>
            <TableHead>{cow("companies.column.added")}</TableHead>
            <TableHead>{cow("companies.column.signals")}</TableHead>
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
