/**
 * Drafts sent without edits, by the model that wrote them: reply drafts
 * approved and sent, and researched first emails approved in Review. The
 * share people approve unchanged is how models are compared; each count
 * opens the threads it counts (AC-F043-3).
 */
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Period, ResultModelGroup } from "../queries.ts";
import { countOf, shareOf } from "./format.ts";
import { ThreadLink } from "./thread-link.tsx";

export function modelName(group: ResultModelGroup): string {
  return t(group.kind === "reply" ? "results.model.reply" : "results.model.firstEmail", {
    model: group.label,
  });
}

export function ModelTable({ groups, period }: { groups: ResultModelGroup[]; period: Period }) {
  return (
    <Table className="ce-results__table">
      <TableCaption>{t("results.model.caption")}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t("results.column.model")}</TableHead>
          <TableHead>{t("results.column.drafts")}</TableHead>
          <TableHead>{t("results.column.unedited")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((group) => {
          const name = modelName(group);
          const target = { dimension: "model" as const, key: group.key, label: name };
          return (
            <TableRow key={group.key}>
              <TableCell className="ce-results__name">{name}</TableCell>
              <TableCell>
                <ThreadLink
                  period={period}
                  target={target}
                  measure="drafts"
                  label={t("results.open.drafts", { name, count: countOf(group.drafts) })}
                >
                  {countOf(group.drafts)}
                </ThreadLink>
              </TableCell>
              <TableCell>
                <ThreadLink
                  period={period}
                  target={target}
                  measure="unedited"
                  label={t("results.open.unedited", {
                    name,
                    share: shareOf(group.unedited, group.drafts),
                  })}
                >
                  {shareOf(group.unedited, group.drafts)}
                </ThreadLink>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
