/**
 * `/settings/attributes` (CR-127): the facts the workspace keeps about
 * companies, contacts and its own members, each with a key that says what
 * it holds, a title and what it means to the AI. Everyone sees them;
 * Owners and Admins (`settings.update`) add, edit, archive and restore
 * them. Values are set on the company page and beside inbox threads; each
 * member sets their own under About you.
 */
import { Button, EmptyState, Skeleton } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AttributeValues } from "../../../components/attributes/attribute-values.tsx";
import {
  ME,
  TARGETS,
  useAttributeList,
  useDefinesAttributes,
  useDefinitionChanges,
  type Attribute,
} from "../../../components/attributes/queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { SettingsHeader } from "../components/settings-header.tsx";
import { DefinitionDialog } from "./components/definition-dialog.tsx";
import { ArchivedList, DefinitionList } from "./components/definition-list.tsx";
import { aaw } from "./components/messages.ts";
import { useAttributesSettingsStyles } from "./components/attributes-settings-styles.ts";

export const Route = createFileRoute("/settings/attributes/")({
  component: AttributesScreen,
});

function AttributesScreen() {
  useAttributesSettingsStyles();
  const active = useAttributeList();
  const archived = useAttributeList(true);
  const admin = useDefinesAttributes();
  const changes = useDefinitionChanges();
  const [editing, setEditing] = useState<Attribute | "new" | null>(null);
  const add = admin ? (
    <Button
      variant="primary"
      onClick={() => {
        changes.create.reset();
        setEditing("new");
      }}
    >
      {aaw("attributes.add")}
    </Button>
  ) : null;

  let body;
  if (active.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={aaw("attributes.loading")} />;
  else if (active.isError) body = <ApiProblem area="companies" error={active.error} />;
  else if (active.data.items.length === 0 && (archived.data?.items.length ?? 0) === 0)
    body = (
      <EmptyState
        title={aaw("attributes.emptyTitle")}
        text={aaw("attributes.emptyText")}
        action={add ?? <p className="ui-small">{aaw("attributes.emptyMember")}</p>}
      />
    );
  else
    body = (
      <>
        {TARGETS.map((target) => (
          <DefinitionList
            key={target}
            target={target}
            attributes={active.data.items}
            admin={admin}
            changes={changes}
            onEdit={setEditing}
          />
        ))}
        <ArchivedList
          attributes={archived.data?.items ?? []}
          admin={admin}
          changes={changes}
          onEdit={setEditing}
        />
      </>
    );

  return (
    <div className="ce-app-page ce-settings ce-attributes-settings">
      <SettingsHeader title={aaw("attributes.title")} text={aaw("attributes.text")} actions={add} />
      {body}
      <section className="ce-app-settings ce-attributes-settings__you">
        <AttributeValues
          target="member"
          entityId={ME}
          title={aaw("attributes.you.title")}
          text={aaw("attributes.you.text")}
          settingsLink={false}
        />
      </section>
      {editing === null ? null : (
        <DefinitionDialog
          key={editing === "new" ? "new" : editing.id}
          editing={editing === "new" ? null : editing}
          changes={changes}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
