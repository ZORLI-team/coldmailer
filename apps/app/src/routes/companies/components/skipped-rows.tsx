/** The rows an import left out, each with its reason in words (AC-F036-1). */
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ce/ui";
import { cow, type CompaniesWord } from "./messages.ts";
import type { ImportSkip } from "../queries.ts";

const REASONS: Readonly<Record<ImportSkip["reason"], CompaniesWord>> = {
  missing_domain: "companies.reason.missing_domain",
  invalid_domain: "companies.reason.invalid_domain",
  personal_email_domain: "companies.reason.personal_email_domain",
  value_too_long: "companies.reason.value_too_long",
  invalid_email: "companies.reason.invalid_email",
  invalid_time_zone: "companies.reason.invalid_time_zone",
  duplicate_in_file: "companies.reason.duplicate_in_file",
  already_in_workspace: "companies.reason.already_in_workspace",
  suppressed: "companies.reason.suppressed",
  do_not_contact: "companies.reason.do_not_contact",
  company_archived: "companies.reason.company_archived",
};

/** Why an import left this out, in words. */
export const skipReason = (skipped: ImportSkip): string => cow(REASONS[skipped.reason]);

export function SkippedRows({ skipped }: { skipped: readonly ImportSkip[] }) {
  if (skipped.length === 0) return null;
  return (
    <Table>
      <TableCaption>{cow("companies.skipped.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{cow("companies.skipped.row")}</TableHead>
          <TableHead>{cow("companies.skipped.part")}</TableHead>
          <TableHead>{cow("companies.skipped.reason")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {skipped.map((entry) => (
          <TableRow key={`${String(entry.row)}-${entry.part}-${entry.reason}`}>
            <TableCell>{entry.row}</TableCell>
            <TableCell>
              {cow(
                entry.part === "company"
                  ? "companies.skipped.row.all"
                  : "companies.skipped.row.person",
              )}
            </TableCell>
            <TableCell>{skipReason(entry)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
