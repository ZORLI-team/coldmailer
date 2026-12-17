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
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { lw } from "../components/messages.ts";
import { dateOf } from "../../sequences/components/labels.ts";
import { useSequencesStyles } from "../../../styles/screens/sequences.ts";
import { useCampaignsStyles } from "../../../styles/screens/campaigns.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useDoNotContact, useDoNotContactChanges } from "../queries.ts";

export const Route = createFileRoute("/campaigns/do-not-contact/")({
  component: DoNotContactScreen,
});

function DoNotContactScreen() {
  useSequencesStyles();
  useCampaignsStyles();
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
            lw("campaigns.dnc.added", {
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
  if (list.isPending) body = <Skeleton shape="row" aria-label={lw("campaigns.dnc.loading")} />;
  else if (list.isError) body = <ApiProblem area="campaigns" error={list.error} />;
  else if (list.data.items.length === 0)
    body = (
      <EmptyState title={lw("campaigns.dnc.emptyTitle")} text={lw("campaigns.dnc.emptyText")} />
    );
  else
    body = (
      <Table className="ce-campaign__table">
        <TableCaption>{lw("campaigns.dnc.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{lw("campaigns.dnc.column.domain")}</TableHead>
            <TableHead>{lw("campaigns.dnc.column.added")}</TableHead>
            <TableHead aria-label={lw("campaigns.dnc.column.actions")} />
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.data.items.map((row) => (
            <TableRow key={row.domain}>
              <TableCell>{row.domain}</TableCell>
              <TableCell>
                {lw(row.source === "crm" ? "campaigns.dnc.fromCrm" : "campaigns.dnc.fromList", {
                  date: dateOf(row.addedAt),
                })}
              </TableCell>
              <TableCell>
                <Button
                  variant="quiet"
                  disabled={changes.remove.isPending}
                  aria-label={lw("campaigns.dnc.removeFor", { domain: row.domain })}
                  onClick={() => {
                    changes.remove.mutate({ path: { domain: row.domain } });
                  }}
                >
                  {lw("campaigns.dnc.remove")}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );

  return (
    <div className="ce-app-page ce-sequence">
      <PageHeader
        back={<Link to="/campaigns">{lw("campaigns.back")}</Link>}
        title={lw("campaigns.dnc.title")}
        text={lw("campaigns.dnc.text")}
      />
      <form
        className="ce-sequence__rules"
        onSubmit={submit}
        aria-label={lw("campaigns.dnc.importLabel")}
      >
        <Field label={lw("campaigns.dnc.csv")} hint={lw("campaigns.dnc.csvHint")}>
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
            busy={changes.add.isPending}
            type="submit"
            variant="primary"
            disabled={changes.add.isPending || csv.trim() === ""}
          >
            {lw("campaigns.dnc.import")}
          </Button>
        </div>
      </form>
      {body}
    </div>
  );
}
