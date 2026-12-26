/**
 * `/settings/tracking-domains` (F-045 screens: Settings: tracking domains):
 * the workspace's branded tracking hostnames. Adding one creates a
 * Cloudflare for SaaS custom hostname and shows the CNAME to add; each is
 * Pending until Cloudflare sees it and issues the certificate, then Active;
 * a daily check pauses one whose CNAME or certificate breaks (AC-F045-1,
 * AC-F045-3). Instance admins also set up Cloudflare for SaaS here. The
 * removal confirmation says unsubscribe links already sent keep working for
 * TRACKING_DOMAIN_REMOVED_KEEP_DAYS while the CNAME stays (T-085).
 */
import { useReadSession } from "@ce/client";
import { TRACKING_DOMAIN_REMOVED_KEEP_DAYS } from "@ce/core/constants";
import { EmptyState, Loading, Notice, toast } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { tdw } from "./components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { SettingsLock } from "../components/settings-lock.tsx";
import { AddDomain } from "./components/add-domain.tsx";
import { CnameRecords } from "./components/cname-records.tsx";
import { DomainsTable } from "./components/domains-table.tsx";
import { WebsiteDialog } from "./components/website-dialog.tsx";
import { InstanceSetup } from "./components/instance-setup.tsx";
import { TrackingSwitches } from "./components/tracking-switches.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useTrackingChanges, useTrackingDomains, type TrackingDomain } from "./queries.ts";

export const Route = createFileRoute("/settings/tracking-domains/")({
  component: TrackingDomainsScreen,
});

function TrackingDomainsScreen() {
  const domains = useTrackingDomains();
  const session = useReadSession();
  const changes = useTrackingChanges();
  const [removing, setRemoving] = useState<TrackingDomain | null>(null);
  const [editing, setEditing] = useState<TrackingDomain | null>(null);
  const instanceAdmin = session.data?.session.instanceAdmin === true;

  let body;
  if (domains.isPending) body = <Loading shape="list" label={tdw("trackingDomains.loading")} />;
  else if (domains.isLoadingError)
    body = <ApiProblem area="trackingDomains" error={domains.error} />;
  else {
    const { items, setup } = domains.data;
    body = (
      <>
        {setup.configured ? null : (
          <Notice title={tdw("trackingDomains.notSetUp.title")}>
            {tdw(
              instanceAdmin ? "trackingDomains.notSetUp.admin" : "trackingDomains.notSetUp.member",
            )}
          </Notice>
        )}
        <TrackingSwitches />
        <AddDomain add={changes.add} ready={setup.configured} />
        {items.length === 0 ? (
          <EmptyState
            title={tdw("trackingDomains.emptyTitle")}
            text={tdw("trackingDomains.emptyText")}
          />
        ) : (
          <>
            <ApiProblem
              area="trackingDomains"
              error={changes.check.error ?? changes.remove.error}
            />
            <DomainsTable
              domains={items}
              busy={changes.check.isPending}
              onCheck={(domain) => {
                changes.check.mutate(
                  { path: { id: domain.id } },
                  {
                    onSuccess: () =>
                      toast(tdw("trackingDomains.checked", { hostname: domain.hostname })),
                  },
                );
              }}
              onRemove={setRemoving}
              onWebsite={setEditing}
            />
            <CnameRecords domains={items} />
          </>
        )}
      </>
    );
  }

  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader title={tdw("trackingDomains.title")} text={tdw("trackingDomains.text")} />
      <SettingsLock>{body}</SettingsLock>
      {instanceAdmin ? <InstanceSetup changes={changes} /> : null}
      <WebsiteDialog
        domain={editing}
        update={changes.update}
        onClose={() => {
          changes.update.reset();
          setEditing(null);
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={tdw("trackingDomains.removeTitle", { hostname: removing?.hostname ?? "" })}
        text={tdw("trackingDomains.removeText", { days: TRACKING_DOMAIN_REMOVED_KEEP_DAYS })}
        confirmLabel={tdw("trackingDomains.remove")}
        caution
        busy={changes.remove.isPending}
        onConfirm={() => {
          if (removing === null) return;
          const { id, hostname } = removing;
          changes.remove.mutate(
            { path: { id } },
            {
              onSettled: () => {
                setRemoving(null);
              },
              onSuccess: () => {
                toast(tdw("trackingDomains.removed", { hostname }));
              },
            },
          );
        }}
      />
    </div>
  );
}
