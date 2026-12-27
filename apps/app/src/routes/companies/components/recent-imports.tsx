/**
 * The latest imports under the import form (CR-247): when, what each added,
 * the way to those companies, and undoing it.
 */
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
  TextLink,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { Age } from "../../../components/time-zone/age.tsx";
import { formatCount } from "../../../lib/format.ts";
import { useRecentImports, type ImportResult } from "../queries.ts";
import { cow } from "./messages.ts";
import { UndoImport } from "./undo-import.tsx";

/** Enough to find the one that went wrong; older ones are in the API. */
const SHOWN = 5;

/** What an import is called: its file, or how its companies were given. */
export const importName = ({ fileName, source }: ImportResult): string =>
  fileName ??
  cow(source === "discovery" ? "companies.source.discovery" : "companies.source.domainList");

export function RecentImports() {
  const imports = useRecentImports();
  // What is under the form is extra: without it, importing works all the same.
  const items = imports.data?.items.slice(0, SHOWN) ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-label={cow("companies.recent.title")}>
      <h2 className="ui-title">{cow("companies.recent.title")}</h2>
      <Table>
        <TableCaption>{cow("companies.recent.title")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{cow("companies.recent.import")}</TableHead>
            <TableHead>{cow("companies.column.added")}</TableHead>
            <TableHead>{cow("companies.recent.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((each) => (
            <TableRow key={each.id}>
              <TableCell>
                <TableStack
                  primary={importName(each)}
                  secondary={cow("companies.recent.added", {
                    companies: formatCount(each.companiesAdded),
                    contacts: formatCount(each.contactsAdded),
                  })}
                />
              </TableCell>
              <TableCell>
                <Age at={each.importedAt} />
              </TableCell>
              <TableCell>
                {each.companiesAdded === 0 ? null : (
                  <div className="ce-app-form__actions">
                    <TextLink asChild standalone size="small">
                      <Link to={APP_ROUTES.companies} search={{ import: each.id }}>
                        {cow("companies.recent.show")}
                      </Link>
                    </TextLink>
                    <UndoImport result={each} />
                  </div>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
