/**
 * `/settings/developers` (F-048 screens: Settings: webhooks, API keys):
 * the workspace's outgoing webhooks (endpoints with signed deliveries, each
 * endpoint's delivery log and replay, a test delivery) and its API keys
 * (one role each, shown once, revoked here). Connecting an AI agent over
 * MCP (T-088) has its own screen, Connect an agent, since T-095; the header
 * leads there. Admins only; loaded only when opened.
 */
import { Button, EmptyState, Loading, toast } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ConfirmDialog } from "../../../components/confirm-dialog.tsx";
import { WEBHOOK_OUT_MAX_HOURS } from "@ce/core/constants";
import { dvw } from "./components/messages.ts";
import { AGENT_PATH } from "../../../components/layout/app-nav.tsx";
import { sw } from "../components/messages.ts";
import { SettingsHeader } from "../components/settings-header.tsx";
import { SettingsLock } from "../components/settings-lock.tsx";
import { AddEndpoint } from "./components/add-endpoint.tsx";
import { Deliveries } from "./components/deliveries.tsx";
import { useDevelopersStyles } from "../../../styles/screens/developers.ts";
import { EndpointsTable } from "./components/endpoints-table.tsx";
import { KeysTable } from "./components/keys-table.tsx";
import { MakeKey } from "./components/make-key.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import {
  useDeveloperChanges,
  useEndpoints,
  useKeys,
  type ApiKey,
  type WebhookEndpoint,
} from "./queries.ts";

export const Route = createFileRoute("/settings/developers/")({
  component: DevelopersScreen,
});

type Pending = { kind: "endpoint"; endpoint: WebhookEndpoint } | { kind: "key"; key: ApiKey };

function ListLoading() {
  return <Loading shape="list" label={dvw("developers.loading")} />;
}

function Webhooks({ onRemove }: { onRemove: (endpoint: WebhookEndpoint) => void }) {
  const endpoints = useEndpoints();
  const changes = useDeveloperChanges();
  const [shown, setShown] = useState<string | null>(null);
  if (endpoints.isPending) return <ListLoading />;
  if (endpoints.isLoadingError) return <ApiProblem area="developers" error={endpoints.error} />;
  const { items, events } = endpoints.data;
  const showing = items.find((each) => each.id === shown) ?? null;
  return (
    <>
      <AddEndpoint add={changes.addEndpoint} events={events} />
      {items.length === 0 ? (
        <EmptyState
          title={dvw("developers.endpoints.emptyTitle")}
          text={dvw("developers.endpoints.emptyText")}
        />
      ) : (
        <EndpointsTable
          endpoints={items}
          busy={changes.testEndpoint.isPending || changes.updateEndpoint.isPending}
          onShow={(endpoint) => {
            setShown(endpoint.id);
          }}
          onTest={(endpoint) => {
            setShown(endpoint.id);
            changes.testEndpoint.mutate(
              { path: { id: endpoint.id } },
              {
                onSuccess: (answer) => {
                  toast(
                    dvw(
                      answer.delivery.status === "delivered"
                        ? "developers.test.ok"
                        : "developers.test.failed",
                    ),
                  );
                },
              },
            );
          }}
          onToggle={(endpoint) => {
            changes.updateEndpoint.mutate({
              path: { id: endpoint.id },
              body: { enabled: !endpoint.enabled },
            });
          }}
          onRemove={onRemove}
        />
      )}
      <ApiProblem
        area="developers"
        error={changes.testEndpoint.error ?? changes.updateEndpoint.error}
      />
      {showing === null ? null : <Deliveries endpoint={showing} replay={changes.replay} />}
    </>
  );
}

function Keys({ onRevoke }: { onRevoke: (key: ApiKey) => void }) {
  const keys = useKeys();
  const changes = useDeveloperChanges();
  if (keys.isPending) return <ListLoading />;
  if (keys.isLoadingError) return <ApiProblem area="developers" error={keys.error} />;
  const { items, roles } = keys.data;
  return (
    <>
      <MakeKey create={changes.createKey} roles={roles} />
      {items.length === 0 ? (
        <EmptyState
          title={dvw("developers.keys.emptyTitle")}
          text={dvw("developers.keys.emptyText")}
        />
      ) : (
        <KeysTable keys={items} busy={changes.revokeKey.isPending} onRevoke={onRevoke} />
      )}
    </>
  );
}

function DevelopersScreen() {
  useDevelopersStyles();
  const changes = useDeveloperChanges();
  const [pending, setPending] = useState<Pending | null>(null);
  const endpoint = pending?.kind === "endpoint" ? pending.endpoint : null;
  const key = pending?.kind === "key" ? pending.key : null;
  return (
    <div className="ce-app-page ce-settings">
      <SettingsHeader
        title={dvw("developers.title")}
        text={dvw("developers.text")}
        actions={
          <Button asChild variant="secondary">
            <Link to={AGENT_PATH}>{sw("agent.action")}</Link>
          </Button>
        }
      />
      <SettingsLock>
        <section className="ce-app-settings" aria-label={dvw("developers.webhooks.heading")}>
          <h2 className="ui-title">{dvw("developers.webhooks.heading")}</h2>
          <p className="ui-small">
            {dvw("developers.webhooks.text", { hours: WEBHOOK_OUT_MAX_HOURS })}
          </p>
          <Webhooks
            onRemove={(each) => {
              setPending({ kind: "endpoint", endpoint: each });
            }}
          />
        </section>
        <section className="ce-app-settings" aria-label={dvw("developers.keys.heading")}>
          <h2 className="ui-title">{dvw("developers.keys.heading")}</h2>
          <p className="ui-small">{dvw("developers.keys.text")}</p>
          <Keys
            onRevoke={(each) => {
              setPending({ kind: "key", key: each });
            }}
          />
        </section>
      </SettingsLock>
      <ApiProblem
        area="developers"
        error={changes.removeEndpoint.error ?? changes.revokeKey.error}
      />
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={
          endpoint === null
            ? dvw("developers.keys.revokeTitle", { name: key?.name ?? "" })
            : dvw("developers.endpoints.removeTitle", { url: endpoint.url })
        }
        text={dvw(
          endpoint === null ? "developers.keys.revokeText" : "developers.endpoints.removeText",
        )}
        confirmLabel={dvw(
          endpoint === null ? "developers.keys.revoke" : "developers.endpoints.remove",
        )}
        caution
        busy={changes.removeEndpoint.isPending || changes.revokeKey.isPending}
        onConfirm={() => {
          const done = {
            onSettled: () => {
              setPending(null);
            },
          };
          if (endpoint !== null) changes.removeEndpoint.mutate({ path: { id: endpoint.id } }, done);
          else if (key !== null) changes.revokeKey.mutate({ path: { id: key.id } }, done);
        }}
      />
    </div>
  );
}
