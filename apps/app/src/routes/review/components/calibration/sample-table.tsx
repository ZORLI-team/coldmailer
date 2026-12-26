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
import { rw } from "../messages.ts";
import type { CalibrationChanges, SampleCompany } from "../../queries.ts";

function found(company: SampleCompany): string {
  if (company.research === "running" || company.research === null) return rw("calibration.reading");
  if (company.research === "waiting") return rw("calibration.withAgents");
  if (company.research === "failed" || company.research === "stopped")
    return rw("calibration.failed");
  const said = company.brief ?? company.fit?.reason ?? rw("calibration.thin");
  const score = company.fit?.score ?? null;
  return score === null ? said : rw("calibration.found", { said, score });
}

const MARKS = [
  { mark: "fit", label: "calibration.fit" },
  { mark: "not_fit", label: "calibration.notFit" },
] as const;

export function SampleTable({
  personaId,
  sample,
  mark,
  mayMark,
}: {
  personaId: string;
  sample: readonly SampleCompany[];
  mark: CalibrationChanges["mark"];
  /** Whether the person may say who fits; the marks are read only otherwise. */
  mayMark: boolean;
}) {
  return (
    <Table>
      <TableCaption>{rw("calibration.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{rw("calibration.company")}</TableHead>
          <TableHead>{rw("calibration.foundTitle")}</TableHead>
          <TableHead>{rw("calibration.call")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sample.map((company) => {
          const marking = mark.isPending && mark.variables.path.companyId === company.companyId;
          const ready = !["running", "waiting", null].includes(company.research);
          return (
            <TableRow key={company.companyId}>
              <TableCell className="ui-label">{company.name}</TableCell>
              <TableCell>{found(company)}</TableCell>
              <TableCell>
                <span
                  className="ce-calibration__call"
                  role="group"
                  aria-label={rw("calibration.callFor", { company: company.name })}
                >
                  {MARKS.map((each) => (
                    <Button
                      key={each.mark}
                      aria-pressed={company.mark === each.mark}
                      busy={marking && mark.variables.body.mark === each.mark}
                      disabled={!ready || !mayMark || mark.isPending}
                      onClick={() => {
                        mark.mutate({
                          path: { id: personaId, companyId: company.companyId },
                          body: { mark: each.mark },
                        });
                      }}
                    >
                      {rw(each.label)}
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
