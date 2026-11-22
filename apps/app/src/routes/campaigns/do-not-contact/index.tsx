/**
 * `/campaigns/do-not-contact` (AC-F042-3; T-053): the workspace's
 * do-not-contact domains. Paste a CSV (a domain, website or email column, or
 * one domain a line); imports of companies skip these domains and no
 * campaign enrols or writes to anyone there.
 */
import {
  Button,
  EmptyState,
  Field,
  Skeleton,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  toast,
} from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";
import { dateOf } from "../../sequences/components/labels.ts";
import "../../sequences/components/sequences.css";
import "../components/campaigns.css";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useDoNotContact, useDoNotContactChanges } from "../queries.ts";

export const Route = createFileRoute("/campaigns/do-not-contact/")({
  component: DoNotContactScreen,
});

function DoNotContactScreen() {
  const list = useDoNotContact();
  const changes = useDoNotContactChanges();
  const [csv, setCsv] = useState("");

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    changes.add.mutate(
      { body: { csv, source: "csv" } },
      {
        onSuccess: (result) => {
          setCsv("");
          toast(
            t("campaigns.dnc.added", {
              added: result.added,
              listed: result.alreadyListed,
              invalid: result.invalid,
            }),
          );
        },
      },
    );
  };

  let body;
  if (list.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("campaigns.dnc.loading")} />;
  else if (list.isError) body = <ApiProblem area="campaigns" error={list.error} />;
  else if (list.data.items.length === 0)
    body = <EmptyState title={t("campaigns.dnc.emptyTitle")} text={t("campaigns.dnc.emptyText")} />;
  else
    body = (
      <Table className="ce-campaign__table">
        <TableCaption>{t("campaigns.dnc.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("campaigns.dnc.column.domain")}</TableHead>
            <TableHead>{t("campaigns.dnc.column.added")}</TableHead>
            <TableHead aria-label={t("campaigns.dnc.column.actions")} />
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.data.items.map((row) => (
            <TableRow key={row.domain}>
              <TableCell>{row.domain}</TableCell>
              <TableCell>
                {t(row.source === "crm" ? "campaigns.dnc.fromCrm" : "campaigns.dnc.fromList", {
                  date: dateOf(row.addedAt),
                })}
              </TableCell>
              <TableCell>
                <Button
                  variant="quiet"
                  disabled={changes.remove.isPending}
                  aria-label={t("campaigns.dnc.removeFor", { domain: row.domain })}
                  onClick={() => {
                    changes.remove.mutate({ path: { domain: row.domain } });
                  }}
                >
                  {t("campaigns.dnc.remove")}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );

  return (
    <div className="ce-app-page ce-sequence">
      <Link to="/campaigns" className="ui-small">
        {t("campaigns.back")}
      </Link>
      <div className="ce-sequence__title">
        <h1 className="ui-display">{t("campaigns.dnc.title")}</h1>
        <p className="ui-body">{t("campaigns.dnc.text")}</p>
      </div>
      <form
        className="ce-sequence__rules"
        onSubmit={submit}
        aria-label={t("campaigns.dnc.importLabel")}
      >
        <Field label={t("campaigns.dnc.csv")} hint={t("campaigns.dnc.csvHint")}>
          <Textarea
            value={csv}
            rows={4}
            spellCheck={false}
            onChange={(event) => {
              setCsv(event.target.value);
            }}
          />
        </Field>
        <ApiProblem area="campaigns" error={changes.add.error} />
        <div>
          <Button
            type="submit"
            variant="primary"
            disabled={changes.add.isPending || csv.trim() === ""}
          >
            {t("campaigns.dnc.import")}
          </Button>
        </div>
      </form>
      {body}
    </div>
  );
}
