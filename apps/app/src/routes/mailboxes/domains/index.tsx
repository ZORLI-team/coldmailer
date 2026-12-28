/**
 * `/mailboxes/domains` (F-022 screens: Mailboxes and domains, the Sending
 * domains part of design/screens/Mailboxes.dc.html): the workspace's
 * sending domains with their MX, SPF, DKIM and DMARC checks, the exact
 * record to add for each that fails, adding and checking domains, the main
 * domain kept out of cold campaigns, and Cloudflare DNS writes.
 */
import { EmptyState, Loading, toast } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useSendingDomains } from "../../../lib/mailboxes.ts";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { AgentFill } from "../../../components/guide/agent-fill.tsx";
import { gt } from "../../../components/guide/messages.ts";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { SettingsLock } from "../../settings/components/settings-lock.tsx";
import { mxw } from "../components/messages.ts";
import { AddDomain } from "./components/add-domain.tsx";
import { Blocklists, ListedDomains } from "./components/blocklists.tsx";
import { CloudflareToken } from "./components/cloudflare-token.tsx";
import { DeliveryTable } from "./components/delivery-table.tsx";
import { DomainsTable } from "./components/domains-table.tsx";
import { MainDomain } from "./components/main-domain.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { RecordFixes, RecordImprovements } from "./components/record-fixes.tsx";
import { useDomainChanges, type SendingDomain } from "./queries.ts";

export const Route = createFileRoute("/mailboxes/domains/")({
  component: SendingDomainsScreen,
});

function SendingDomainsScreen() {
  const domains = useSendingDomains();
  const changes = useDomainChanges();
  const [removing, setRemoving] = useState<SendingDomain | null>(null);

  let body;
  if (domains.isPending) body = <Loading shape="list" label={mxw("sendingDomains.loading")} />;
  else if (domains.isLoadingError)
    body = <ApiProblem area="sendingDomains" error={domains.error} />;
  else
    body = (
      <>
        <AddDomain suggestions={domains.data.suggestions} add={changes.add} />
        {domains.data.items.length === 0 ? (
          <EmptyState
            title={mxw("sendingDomains.emptyTitle")}
            text={mxw("sendingDomains.emptyText")}
          />
        ) : (
          <>
            <ApiProblem
              area="sendingDomains"
              error={changes.check.error ?? changes.remove.error ?? changes.write.error}
            />
            <ListedDomains domains={domains.data.items} />
            <DomainsTable
              domains={domains.data.items}
              busy={changes.check.isPending}
              onCheck={(domain) => {
                changes.check.mutate(
                  { path: { id: domain.id } },
                  {
                    onSuccess: () =>
                      toast(mxw("sendingDomains.checked", { domain: domain.domain })),
                  },
                );
              }}
              onRemove={setRemoving}
            />
            <RecordFixes
              domains={domains.data.items}
              cloudflare={domains.data.cloudflare.connected}
              write={changes.write}
              selector={changes.selector}
            />
            <RecordImprovements
              domains={domains.data.items}
              cloudflare={domains.data.cloudflare.connected}
              write={changes.write}
              selector={changes.selector}
            />
            <Blocklists domains={domains.data.items} />
            <DeliveryTable domains={domains.data.items} />
          </>
        )}
        <MainDomain save={changes.saveMainDomain} />
        <CloudflareToken
          connection={domains.data.cloudflare}
          save={changes.saveToken}
          forget={changes.forgetToken}
        />
      </>
    );

  return (
    <div className="ce-app-page">
      <PageHeader
        back={<Link to={APP_ROUTES.mailboxes}>{mxw("sendingDomains.back")}</Link>}
        title={mxw("sendingDomains.title")}
        text={mxw("sendingDomains.text")}
        actions={<AgentFill prompt={gt("for.domain")} />}
      />
      <SettingsLock>{body}</SettingsLock>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={mxw("sendingDomains.removeTitle", { domain: removing?.domain ?? "" })}
        text={mxw("sendingDomains.removeText")}
        confirmLabel={mxw("sendingDomains.remove")}
        caution
        busy={changes.remove.isPending}
        onConfirm={() => {
          if (removing === null) return;
          const { id, domain } = removing;
          changes.remove.mutate(
            { path: { id } },
            {
              onSettled: () => {
                setRemoving(null);
              },
              onSuccess: () => {
                toast(mxw("sendingDomains.removed", { domain }));
              },
            },
          );
        }}
      />
    </div>
  );
}
