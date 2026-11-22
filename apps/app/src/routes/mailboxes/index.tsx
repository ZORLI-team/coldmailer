/**
 * `/mailboxes` (F-018, F-021, F-022 screens: Mailboxes and domains, from
 * design/screens/Mailboxes.dc.html; T-040): every mailbox with today's
 * sends against its cap, warm-up, bounces and health; what needs someone
 * (a mailbox to reconnect, one the bounce rate paused) with its fix; the
 * sending domains' checks; and the ways to connect a mailbox and to fix a
 * domain. The screen's parts live in `./index/`.
 */
import { Button, EmptyState, Skeleton, toast } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { t } from "../../messages/index.ts";
import { Attention } from "./index/components/attention.tsx";
import { DomainsSummary } from "./index/components/domains-summary.tsx";
import { MailboxesTable } from "./index/components/mailboxes-table.tsx";
import "./index/components/mailboxes.css";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { useMailboxHealth, useResume, type MailboxHealth } from "./index/queries.ts";

export const Route = createFileRoute("/mailboxes/")({
  component: MailboxesScreen,
});

function MailboxesScreen() {
  const health = useMailboxHealth();
  const resume = useResume();
  const onResume = (mailbox: MailboxHealth) => {
    resume.mutate(
      { path: { id: mailbox.id } },
      {
        onSuccess: () => {
          toast(t("mailboxes.resumed", { address: mailbox.address }));
        },
      },
    );
  };

  let body;
  if (health.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("mailboxes.loading")} />;
  else if (health.isError) body = <ApiProblem area="mailboxes" error={health.error} />;
  else if (health.data.items.length === 0)
    body = <EmptyState title={t("mailboxes.emptyTitle")} text={t("mailboxes.emptyText")} />;
  else
    body = (
      <>
        <Attention mailboxes={health.data.items} busy={resume.isPending} onResume={onResume} />
        <ApiProblem area="mailboxes" error={resume.error} />
        <section className="ce-app-settings" aria-label={t("mailboxes.heading")}>
          <h2 className="ui-title">{t("mailboxes.heading")}</h2>
          <MailboxesTable
            mailboxes={health.data.items}
            busy={resume.isPending}
            onResume={onResume}
          />
        </section>
      </>
    );

  return (
    <div className="ce-app-page">
      <div className="ce-mailboxes__head">
        <div className="ce-mailboxes__title">
          <h1 className="ui-display">{t("mailboxes.title")}</h1>
          <p className="ui-body">{t("mailboxes.text")}</p>
        </div>
        <Button asChild variant="primary">
          <Link to="/mailboxes/connect">{t("mailboxes.connect")}</Link>
        </Button>
      </div>
      {body}
      <DomainsSummary />
    </div>
  );
}
