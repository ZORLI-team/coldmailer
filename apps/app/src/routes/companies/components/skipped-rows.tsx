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
import { t, type MessageKey } from "../../../messages/index.ts";
import type { ImportSkip } from "../queries.ts";

const REASONS: Readonly<Record<ImportSkip["reason"], MessageKey>> = {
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
};

export function SkippedRows({ skipped }: { skipped: readonly ImportSkip[] }) {
  if (skipped.length === 0) return null;
  return (
    <Table>
      <TableCaption>{t("companies.skipped.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("companies.skipped.row")}</TableHead>
          <TableHead>{t("companies.skipped.part")}</TableHead>
          <TableHead>{t("companies.skipped.reason")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {skipped.map((entry) => (
          <TableRow key={`${String(entry.row)}-${entry.part}-${entry.reason}`}>
            <TableCell>{entry.row}</TableCell>
            <TableCell>
              {t(
                entry.part === "company"
                  ? "companies.skipped.row.all"
                  : "companies.skipped.row.person",
              )}
            </TableCell>
            <TableCell>{t(REASONS[entry.reason])}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
