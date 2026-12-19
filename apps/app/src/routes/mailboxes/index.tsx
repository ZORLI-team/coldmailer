/**
 * `/mailboxes` (F-018, F-021, F-022 screens: Mailboxes and domains, from
 * design/screens/Mailboxes.dc.html; T-040): every mailbox with today's
 * sends against its cap, warm-up, bounces and health; what needs someone
 * (a mailbox to reconnect, one the bounce rate paused) with its fix; the
 * sending domains' checks; and the ways to connect a mailbox and to fix a
 * domain. The screen's parts live in `./index/`.
 */
import { Button, EmptyState, Loading, toast } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { OWNERSHIP_MANAGE, useHolds } from "../../lib/access.ts";
import { mxw } from "./components/messages.ts";
import { Attention } from "./index/components/attention.tsx";
import { DomainsSummary } from "./index/components/domains-summary.tsx";
import { MailboxesTable } from "./index/components/mailboxes-table.tsx";
import { useMailboxesStyles } from "../../styles/screens/mailboxes.ts";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { useMailboxHealth, useResume, type MailboxHealth } from "./index/queries.ts";

export const Route = createFileRoute("/mailboxes/")({
  component: MailboxesScreen,
});

function MailboxesScreen() {
  useMailboxesStyles();
  const health = useMailboxHealth();
  const resume = useResume();
  // The server lets the one who connected a mailbox, or an Owner or Admin, resume it.
  const admin = useHolds(OWNERSHIP_MANAGE) === true;
  const mayResume = (mailbox: MailboxHealth) => mailbox.mine || admin;
  const onResume = (mailbox: MailboxHealth) => {
    resume.mutate(
      { path: { id: mailbox.id } },
      {
        onSuccess: () => {
          toast(mxw("mailboxes.resumed", { address: mailbox.address }));
        },
      },
    );
  };

  let body;
  if (health.isPending) body = <Loading shape="list" label={mxw("mailboxes.loading")} />;
  else if (health.isError) body = <ApiProblem area="mailboxes" error={health.error} />;
  else if (health.data.items.length === 0)
    body = <EmptyState title={mxw("mailboxes.emptyTitle")} text={mxw("mailboxes.emptyText")} />;
  else
    body = (
      <>
        <Attention
          mailboxes={health.data.items}
          busy={resume.isPending}
          onResume={onResume}
          mayResume={mayResume}
        />
        <ApiProblem area="mailboxes" error={resume.error} />
        <section className="ce-app-settings" aria-label={mxw("mailboxes.heading")}>
          <h2 className="ui-title">{mxw("mailboxes.heading")}</h2>
          <MailboxesTable
            mailboxes={health.data.items}
            busy={resume.isPending}
            onResume={onResume}
            mayResume={mayResume}
          />
        </section>
      </>
    );

  return (
    <div className="ce-app-page">
      <PageHeader
        title={mxw("mailboxes.title")}
        text={mxw("mailboxes.text")}
        actions={
          <Button asChild variant="primary">
            <Link to="/mailboxes/connect">{mxw("mailboxes.connect")}</Link>
          </Button>
        }
      />
      {body}
      <DomainsSummary />
    </div>
  );
}
