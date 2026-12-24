/** The companies of a research request and where each stands, on demand (CR-121). */
import {
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  WhyDisclosure,
  type StatusChipProps,
} from "@ce/ui";
import type { ResearchBatch } from "../../queries.ts";
import { rw, type ReviewWord } from "../messages.ts";

type Outcome = ResearchBatch["items"][number]["outcome"];

const TONES: Readonly<Record<Outcome, StatusChipProps["tone"]>> = {
  queued: "neutral",
  running: "waiting",
  researched: "positive",
  failed: "caution",
  skipped: "neutral",
  replaced: "neutral",
  waiting: "waiting",
};

export function ResearchItems({ batch }: { batch: ResearchBatch }) {
  return (
    <WhyDisclosure summary={rw("research.companies")}>
      <Table>
        <TableCaption>{rw("research.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{rw("research.company")}</TableHead>
            <TableHead>{rw("research.outcome")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {batch.items.map((item) => (
            <TableRow key={item.companyId}>
              <TableCell className="ui-label">
                {item.name ?? item.domain ?? item.companyId}
              </TableCell>
              <TableCell>
                <StatusChip tone={TONES[item.outcome]} quiet>
                  {rw(`research.outcome.${item.outcome}` as ReviewWord)}
                </StatusChip>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </WhyDisclosure>
  );
}
