/**
 * The companies table, newest first, page after page as it scrolls (CR-237).
 * Ticked companies are archived, restored or put on do-not-contact together.
 */
import { Link } from "@tanstack/react-router";
import {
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
import { Age } from "../../../components/time-zone/age.tsx";
import { cow, type CompaniesWord } from "./messages.ts";
import { SignalChips } from "./site-signals.tsx";
import { signalLabel } from "../../../components/site-signals/labels.ts";
import type { CompanySummary, useCompanyPages } from "../queries.ts";
import { useApiClient } from "@ce/client";
import { useArchiveMany } from "../../../components/archive-control.tsx";
import { bulkAction, BulkBar } from "../../../components/bulk/bulk-bar.tsx";
import { PickAllHead, PickCell } from "../../../components/bulk/pick.tsx";
import { NextPageButton } from "../../../components/next-page-button.tsx";
import { useSelection, type Selection } from "../../../lib/selection.ts";
import { CompanyPlaceLine } from "../../../components/places/company-place.tsx";

const nameOf = (company: CompanySummary) => company.name ?? company.domain;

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

function Rows({
  items,
  selection,
}: {
  items: readonly CompanySummary[];
  /** Null for someone who may not change companies. */
  selection: Selection<CompanySummary> | null;
}) {
  return (
    <>
      {items.map((company) => (
        <TableRow key={company.id} aria-selected={selection?.has(company) === true || undefined}>
          {selection === null ? null : (
            <PickCell selection={selection} row={company} name={nameOf(company)} />
          )}
          <TableCell>
            <TextLink asChild size="label">
              <Link to={APP_ROUTES.company} params={{ id: company.id }}>
                {nameOf(company)}
              </Link>
            </TextLink>
            <span className="ce-companies__secondary ui-small">{secondary(company)}</span>
          </TableCell>
          <TableCell>
            <CompanyPlaceLine place={company.place} />
          </TableCell>
          <TableCell>{company.people}</TableCell>
          <TableCell>{cow(SOURCES[company.source])}</TableCell>
          <TableCell>
            <Age at={company.addedAt} />
          </TableCell>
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

/** What can be done with the ticked companies. */
function CompanyBar({
  selection,
  archived,
  pages,
}: {
  selection: Selection<CompanySummary>;
  archived: boolean;
  pages: ReturnType<typeof useCompanyPages>;
}) {
  const client = useApiClient();
  const { refresh, action } = useArchiveMany("company", archived);
  const doNotContact = bulkAction<CompanySummary>({
    label: cow("companies.bulk.dnc"),
    confirm: (count) => ({
      title: cow("companies.bulk.dncTitle", { count }),
      text: cow("companies.bulk.dncText"),
    }),
    run: ({ domain }) =>
      client.call("importDoNotContact", { body: { csv: domain, source: "csv" } }),
    done: (count) => cow("companies.bulk.dncDone", { count }),
  });
  return (
    <BulkBar
      selection={selection}
      nameOf={nameOf}
      area="companies"
      refresh={[...refresh, "listDoNotContact", "listPeople"]}
      pages={pages}
      actions={archived ? [action] : [doNotContact, action]}
    />
  );
}

export function CompanyRows({
  pages,
  archived,
  total,
}: {
  pages: ReturnType<typeof useCompanyPages>;
  archived: boolean;
  total?: number | undefined;
}) {
  const { may } = useArchiveMany("company", archived);
  const { items } = pages;
  const selection = useSelection(items, ({ id }) => id);
  return (
    <>
      <Table
        end={
          <NextPageButton pages={pages} area="companies" total={total}>
            {cow("companies.more")}
          </NextPageButton>
        }
      >
        <TableCaption>{cow("companies.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            {may ? <PickAllHead selection={selection} /> : null}
            <TableHead>{cow("companies.column.company")}</TableHead>
            <TableHead>{cow("companies.column.status")}</TableHead>
            <TableHead>{cow("companies.column.people")}</TableHead>
            <TableHead>{cow("companies.column.source")}</TableHead>
            <TableHead>{cow("companies.column.added")}</TableHead>
            <TableHead>{cow("companies.column.signals")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <Rows items={items} selection={may ? selection : null} />
        </TableBody>
      </Table>
      <CompanyBar selection={selection} archived={archived} pages={pages} />
    </>
  );
}
