/**
 * The attributes of one company, contact or member (CR-127): each attribute
 * in use for that kind of record, its value or "Not set", and Set, Change
 * or Clear. Reply drafts read what is set. With no attributes defined yet,
 * it says who defines them and where, or, for someone who may define them,
 * the words and action its screen gives (CR-130).
 */
import { Button, EmptyState, Loading, toast, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { THREADS_LABEL } from "@ce/core/permissions";
import { useHolds } from "../../lib/access.ts";
import { ApiProblem } from "../problem/api-problem.tsx";
import { useAttributeStyles } from "../../styles/screens/attributes.ts";
import { atw, type AttributeWord } from "./messages.ts";
import {
  useAttributeValues,
  useValueChanges,
  type AttributeTarget,
  type AttributeValue,
} from "./queries.ts";
import { shownValue, ValueDialog } from "./value-dialog.tsx";

const EMPTY: Record<AttributeTarget, AttributeWord> = {
  company: "attributes.empty.company",
  contact: "attributes.empty.contact",
  member: "attributes.empty.member",
};
const LABEL: Record<AttributeTarget, AttributeWord> = {
  company: "attributes.label.company",
  contact: "attributes.label.contact",
  member: "attributes.label.member",
};

export interface AttributeValuesProps {
  target: AttributeTarget;
  /** The company or contact id, or `me`. */
  entityId: string;
  /** The heading; none when the surrounding dialog already names the record. */
  title?: string;
  /** A line under the heading. */
  text?: string;
  /** In a dialog: the value under the title at every width. */
  stacked?: boolean;
  /** Whether the empty state links to Settings: Attributes; not on that screen itself. */
  settingsLink?: boolean;
  /**
   * With no attributes defined yet, other words and an action than who
   * defines them and where: for a person who may define them (CR-130).
   */
  empty?: { text: string; action: ReactNode };
}

export function AttributeValues(props: AttributeValuesProps) {
  const { target, entityId, title, text, stacked = false, settingsLink = true, empty } = props;
  useAttributeStyles();
  const values = useAttributeValues(target, entityId);
  const changes = useValueChanges();
  const [editing, setEditing] = useState<AttributeValue | null>(null);
  // Setting a value needs the same permission as the rest of the account.
  const mayChange = useHolds(THREADS_LABEL) !== false;
  const headingId = `attributes-${target}-${entityId}`;
  let body;
  if (values.isPending) body = <Loading shape="row" label={atw("attributes.loading")} />;
  else if (values.isLoadingError) body = <ApiProblem area="companies" error={values.error} />;
  else if (values.data.items.length === 0)
    body = (
      <EmptyState
        title={atw(EMPTY[target])}
        text={empty?.text ?? atw("attributes.empty.text")}
        action={
          empty !== undefined ? (
            empty.action
          ) : settingsLink ? (
            <TextLink asChild>
              <Link to={APP_ROUTES.attributes}>{atw("attributes.empty.link")}</Link>
            </TextLink>
          ) : undefined
        }
      />
    );
  else
    body = (
      <dl className="ce-attributes__list">
        {values.data.items.map((item) => (
          <div key={item.attributeId} className="ce-attributes__item">
            <dt className="ui-label">{item.title}</dt>
            <dd className="ce-attributes__value" data-set={item.value === null ? "false" : "true"}>
              {shownValue(item)}
            </dd>
            <dd className="ce-attributes__actions" hidden={!mayChange}>
              <Button
                size="sm"
                variant="quiet"
                aria-label={atw(
                  item.value === null ? "attributes.setLabel" : "attributes.changeLabel",
                  { title: item.title },
                )}
                onClick={() => {
                  changes.set.reset();
                  setEditing(item);
                }}
              >
                {atw(item.value === null ? "attributes.set" : "attributes.change")}
              </Button>
              {item.value === null ? null : (
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label={atw("attributes.clearLabel", { title: item.title })}
                  disabled={changes.clear.isPending}
                  onClick={() => {
                    changes.clear.mutate(
                      { path: { target, entityId, attributeId: item.attributeId } },
                      {
                        onSuccess: () => toast(atw("attributes.cleared", { title: item.title })),
                      },
                    );
                  }}
                >
                  {atw("attributes.clear")}
                </Button>
              )}
            </dd>
          </div>
        ))}
      </dl>
    );
  return (
    <section
      className="ce-attributes"
      data-stacked={stacked ? "true" : undefined}
      {...(title === undefined
        ? { "aria-label": atw(LABEL[target]) }
        : { "aria-labelledby": headingId })}
    >
      {title === undefined ? null : (
        <h3 id={headingId} className="ui-heading">
          {title}
        </h3>
      )}
      {text === undefined ? null : <p className="ui-small ce-attributes__text">{text}</p>}
      {body}
      <ApiProblem area="account" error={changes.clear.error} />
      {editing === null ? null : (
        <ValueDialog
          target={target}
          entityId={entityId}
          item={editing}
          changes={changes}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}
