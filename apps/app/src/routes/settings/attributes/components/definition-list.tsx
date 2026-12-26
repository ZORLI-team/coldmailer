/**
 * The workspace's attributes by what they are kept about (CR-127): each
 * with its title, key, type and what it means to your agent; Owners and Admins
 * edit and archive them, and restore archived ones.
 */
import { Button, toast } from "@ce/ui";
import type {
  Attribute,
  AttributeTarget,
  DefinitionChanges,
} from "../../../../components/attributes/queries.ts";
import { aaw } from "./messages.ts";

function typeOf(attribute: Attribute): string {
  return attribute.valueType === "choice"
    ? aaw("attributes.type.choice", { choices: (attribute.choices ?? []).join(", ") })
    : aaw(`attributes.type.${attribute.valueType}`);
}

interface RowProps {
  attribute: Attribute;
  admin: boolean;
  changes: DefinitionChanges;
  onEdit: (attribute: Attribute) => void;
}

function DefinitionRow({ attribute, admin, changes, onEdit }: RowProps) {
  const archived = attribute.archivedAt !== null;
  const { title } = attribute;
  const busy = [changes.archive, changes.restore].find((each) => each.isPending)?.variables;
  const toggle = () => {
    changes.archive.reset();
    changes.restore.reset();
    const path = { path: { attributeId: attribute.id } };
    const done = {
      onSuccess: () => {
        toast(aaw(archived ? "attributes.restored" : "attributes.archived", { title }));
      },
    };
    if (archived) changes.restore.mutate(path, done);
    else changes.archive.mutate(path, done);
  };
  return (
    <li className="ce-app-settings__row ce-attribute-row">
      <span className="ce-app-settings__text">
        <span className="ce-app-settings__title">{title}</span>
        <code className="ui-small ce-attribute-row__key">{attribute.key}</code>
        <span className="ui-small">{typeOf(attribute)}</span>
        <span className="ui-small">
          {aaw("attributes.meaning", { description: attribute.description })}
        </span>
      </span>
      {admin ? (
        <span className="ce-attribute-row__actions">
          {archived ? null : (
            <Button
              size="sm"
              aria-label={aaw("attributes.editLabel", { title })}
              onClick={() => {
                changes.update.reset();
                onEdit(attribute);
              }}
            >
              {aaw("attributes.edit")}
            </Button>
          )}
          <Button
            size="sm"
            variant="quiet"
            aria-label={aaw(archived ? "attributes.restoreLabel" : "attributes.archiveLabel", {
              title,
            })}
            busy={busy?.path.attributeId === attribute.id}
            disabled={busy !== undefined}
            onClick={toggle}
          >
            {aaw(archived ? "attributes.restore" : "attributes.archive")}
          </Button>
        </span>
      ) : null}
    </li>
  );
}

export interface DefinitionListProps {
  target: AttributeTarget;
  attributes: readonly Attribute[];
  admin: boolean;
  changes: DefinitionChanges;
  onEdit: (attribute: Attribute) => void;
}

export function DefinitionList({
  target,
  attributes,
  admin,
  changes,
  onEdit,
}: DefinitionListProps) {
  const own = attributes.filter((each) => each.appliesTo === target);
  const heading = `attributes-${target}`;
  return (
    <section className="ce-app-settings" aria-labelledby={heading}>
      <h2 id={heading} className="ui-title">
        {aaw(`attributes.target.${target}`)}
      </h2>
      <p className="ui-body">{aaw(`attributes.targetText.${target}`)}</p>
      <ul className="ce-app-settings__list">
        {own.length === 0 ? (
          <li className="ce-app-settings__row ui-small">{aaw("attributes.noneFor")}</li>
        ) : (
          own.map((attribute) => (
            <DefinitionRow
              key={attribute.id}
              attribute={attribute}
              admin={admin}
              changes={changes}
              onEdit={onEdit}
            />
          ))
        )}
      </ul>
    </section>
  );
}

/** Archived attributes, each with Restore for Owners and Admins. */
export function ArchivedList(props: Omit<DefinitionListProps, "target">) {
  if (props.attributes.length === 0) return null;
  return (
    <section className="ce-app-settings" aria-labelledby="attributes-archived">
      <h2 id="attributes-archived" className="ui-title">
        {aaw("attributes.archivedTitle")}
      </h2>
      <p className="ui-body">{aaw("attributes.archivedText")}</p>
      <ul className="ce-app-settings__list">
        {props.attributes.map((attribute) => (
          <DefinitionRow key={attribute.id} {...props} attribute={attribute} />
        ))}
      </ul>
    </section>
  );
}
