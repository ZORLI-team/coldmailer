/**
 * The calibration sample: each company, what research found (or that it is
 * still reading), and the person's call, Fit or Not a fit, as two pressed
 * buttons (Persona design). A company is marked once its research ends.
 */
import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ce/ui";
import { t } from "../../../../messages/index.ts";
import type { CalibrationChanges, SampleCompany } from "../../queries.ts";

function found(company: SampleCompany): string {
  if (company.research === "running" || company.research === null) return t("calibration.reading");
  if (company.research === "failed" || company.research === "stopped")
    return t("calibration.failed");
  const said = company.brief ?? company.fit?.reason ?? t("calibration.thin");
  const score = company.fit?.score ?? null;
  return score === null ? said : t("calibration.found", { said, score });
}

const MARKS = [
  { mark: "fit", label: "calibration.fit" },
  { mark: "not_fit", label: "calibration.notFit" },
] as const;

export function SampleTable({
  personaId,
  sample,
  mark,
}: {
  personaId: string;
  sample: readonly SampleCompany[];
  mark: CalibrationChanges["mark"];
}) {
  return (
    <Table>
      <TableCaption>{t("calibration.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("calibration.company")}</TableHead>
          <TableHead>{t("calibration.foundTitle")}</TableHead>
          <TableHead>{t("calibration.call")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sample.map((company) => {
          const ready = company.research !== "running" && company.research !== null;
          return (
            <TableRow key={company.companyId}>
              <TableCell className="ui-label">{company.name}</TableCell>
              <TableCell>{found(company)}</TableCell>
              <TableCell>
                <span
                  className="ce-calibration__call"
                  role="group"
                  aria-label={t("calibration.callFor", { company: company.name })}
                >
                  {MARKS.map((each) => (
                    <Button
                      key={each.mark}
                      aria-pressed={company.mark === each.mark}
                      disabled={!ready || mark.isPending}
                      onClick={() => {
                        mark.mutate({
                          path: { id: personaId, companyId: company.companyId },
                          body: { mark: each.mark },
                        });
                      }}
                    >
                      {t(each.label)}
                    </Button>
                  ))}
                </span>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
