/**
 * `/settings/attributes` (CR-127): the facts the workspace keeps about
 * companies, contacts and its own members, each with a key that says what
 * it holds, a title and what it means to your agent. Everyone sees them;
 * Owners and Admins (`settings.update`) add, edit, archive and restore
 * them. Values are set on the company page and beside inbox threads; each
 * member sets their own under About you, and an Owner or Admin picks anyone
 * on the team there to set theirs (CR-129). Owners and Admins also re-read
 * old account memory with today's rules here (CR-131).
 */
import { Button, EmptyState, Loading } from "@ce/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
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
import { MemberValues } from "./components/member-values.tsx";
import { RereadMemory } from "./components/reread-memory.tsx";
import { aaw } from "./components/messages.ts";
import { useAttributesSettingsStyles } from "../../../styles/screens/attributes-settings.ts";

export const Route = createFileRoute("/settings/attributes/")({
  component: AttributesScreen,
});

function AttributesScreen() {
  useAttributesSettingsStyles();
  const active = useAttributeList();
  const archived = useAttributeList(true);
  const admin = useDefinesAttributes();
  const changes = useDefinitionChanges();
  // "member": a new attribute about the team, from About you's empty state (CR-130).
  const [editing, setEditing] = useState<Attribute | "new" | "member" | null>(null);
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
  if (active.isPending) body = <Loading shape="list" label={aaw("attributes.loading")} />;
  else if (active.isLoadingError) body = <ApiProblem area="companies" error={active.error} />;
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
      <ApiProblem
        area="companies"
        title={aaw("attributes.notChanged")}
        error={changes.archive.error ?? changes.restore.error}
      />
      {archived.isLoadingError ? <ApiProblem area="companies" error={archived.error} /> : null}
      <MemberValues
        admin={admin}
        onAdd={() => {
          changes.create.reset();
          setEditing("member");
        }}
      />
      {admin ? <RereadMemory /> : null}
      {editing === null ? null : (
        <DefinitionDialog
          key={typeof editing === "string" ? editing : editing.id}
          editing={typeof editing === "string" ? null : editing}
          {...(editing === "member" ? { target: "member" as const } : {})}
          changes={changes}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
