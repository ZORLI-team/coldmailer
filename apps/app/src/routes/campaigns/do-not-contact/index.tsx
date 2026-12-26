/**
 * `/campaigns/do-not-contact` (AC-F042-3; T-053): the workspace's
 * do-not-contact domains. Paste a CSV (a domain, website or email column, or
 * one domain a line); imports of companies skip these domains and no
 * campaign enrols or writes to anyone there. One person is added by their
 * address instead (CR-164).
 */
import {
  Button,
  EmptyState,
  Field,
  Loading,
  toast,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type SyntheticEvent } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { lw } from "../components/messages.ts";
import { dateOf } from "../../sequences/components/labels.ts";
import { useSequencesStyles } from "../../../styles/screens/sequences.ts";
import { useCampaignsStyles } from "../../../styles/screens/campaigns.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { RoleLock } from "../../../components/role-lock.tsx";
import { useHolds } from "../../../lib/access.ts";
import { t } from "../../../messages/index.ts";
import { AddPerson } from "./components/add-person.tsx";
import { useDoNotContact, useDoNotContactChanges } from "../queries.ts";

export const Route = createFileRoute("/campaigns/do-not-contact/")({
  component: DoNotContactScreen,
});

function DoNotContactScreen() {
  useSequencesStyles();
  useCampaignsStyles();
  const list = useDoNotContact();
  const changes = useDoNotContactChanges();
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const [csv, setCsv] = useState("");
  // CR-139: removing a domain lets campaigns write there again, so it asks first.
  const [removing, setRemoving] = useState<string | null>(null);

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    changes.add.mutate(
      { body: { csv, source: "csv" } },
      {
        onSuccess: (result) => {
          setCsv("");
          toast(
            lw(result.personal > 0 ? "campaigns.dnc.addedPersonal" : "campaigns.dnc.added", {
              personal: result.personal,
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
  if (list.isPending) body = <Loading shape="list" label={lw("campaigns.dnc.loading")} />;
  else if (list.isLoadingError) body = <ApiProblem area="campaigns" error={list.error} />;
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
                {may ? (
                  <Button
                    variant="quiet"
                    disabled={changes.remove.isPending}
                    aria-label={lw("campaigns.dnc.removeFor", { domain: row.domain })}
                    onClick={() => {
                      changes.remove.reset();
                      setRemoving(row.domain);
                    }}
                  >
                    {lw("campaigns.dnc.remove")}
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );

  return (
    <div className="ce-app-page ce-sequence">
      <PageHeader
        back={<Link to={APP_ROUTES.campaigns}>{lw("campaigns.back")}</Link>}
        title={lw("campaigns.dnc.title")}
        text={lw("campaigns.dnc.text")}
      />
      <RoleLock permission={CAMPAIGNS_LAUNCH} text={t("campaigns.forbidden")}>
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
        <AddPerson suppress={changes.suppress} />
      </RoleLock>
      {body}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={lw("campaigns.dnc.confirmTitle", { domain: removing ?? "" })}
        text={lw("campaigns.dnc.confirmText", { domain: removing ?? "" })}
        confirmLabel={lw("campaigns.dnc.confirm")}
        caution
        busy={changes.remove.isPending}
        problem={<ApiProblem area="campaigns" error={changes.remove.error} />}
        onConfirm={() => {
          if (removing === null) return;
          changes.remove.mutate(
            { path: { domain: removing } },
            {
              onSuccess: () => {
                setRemoving(null);
                toast(lw("campaigns.dnc.removed", { domain: removing }));
              },
            },
          );
        }}
      />
    </div>
  );
}
