/**
 * The company's people (CR-124), grouped by the domain of their address,
 * each with who introduced them or whom they report to; a dialog records
 * one more such relationship, and each can be removed. Each person's
 * attributes (CR-127) show under them, with a way to set them. Colleagues
 * someone named who are not contacts yet (CR-130) follow, each with who
 * named them, and can be removed too.
 */
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  EmptyState,
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../messages/index.ts";
import { PersonAttributes } from "../attributes/person-attributes.tsx";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { ApiProblem } from "../problem/api-problem.tsx";
import { aw } from "./messages.ts";
import { Pending } from "./pending.tsx";
import {
  nameOf,
  peopleById,
  useMayChangeAccount,
  type Account,
  type AccountChanges,
  type Person,
  type Relationship,
} from "./queries.ts";

const KINDS = ["introduced_by", "reports_to"] as const;

function PersonSelect(props: {
  label: string;
  people: readonly Person[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={props.label}>
      {(wiring) => (
        <Select value={props.value} onValueChange={props.onChange}>
          <SelectTrigger {...wiring}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {props.people.map((each) => (
              <SelectItem key={each.id} value={each.id}>
                {nameOf(each, aw("account.people.noName"))}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

function RelationshipDialog(props: {
  account: Account;
  changes: AccountChanges;
  onClose: () => void;
}) {
  const { account, changes, onClose } = props;
  const people = account.people.flatMap((group) => group.people);
  const [person, setPerson] = useState(people[0]?.id ?? "");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("introduced_by");
  const [related, setRelated] = useState(people[1]?.id ?? "");
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    changes.addRelationship.mutate(
      {
        path: { id: account.companyId },
        body: { kind, contactId: person, relatedContactId: related },
      },
      { onSuccess: onClose },
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <form onSubmit={submit} aria-label={aw("account.people.dialogTitle")}>
          <DialogBody>
            <DialogTitle>{aw("account.people.dialogTitle")}</DialogTitle>
            <DialogDescription>{aw("account.people.dialogText")}</DialogDescription>
            <PersonSelect
              label={aw("account.people.person")}
              people={people}
              value={person}
              onChange={setPerson}
            />
            <Field label={aw("account.people.kind")}>
              {(wiring) => (
                <Select
                  value={kind}
                  onValueChange={(value) => {
                    setKind(value as typeof kind);
                  }}
                >
                  <SelectTrigger {...wiring}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KINDS.map((each) => (
                      <SelectItem key={each} value={each}>
                        {aw(`account.people.kind.${each}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <PersonSelect
              label={aw("account.people.related")}
              people={people}
              value={related}
              onChange={setRelated}
            />
            <ApiProblem area="account" error={changes.addRelationship.error} />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={changes.addRelationship.isPending}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button
              busy={changes.addRelationship.isPending}
              type="submit"
              variant="primary"
              disabled={changes.addRelationship.isPending || person === related || person === ""}
            >
              {aw("account.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function lineOf(link: Relationship, people: Map<string, Person>): string {
  const other = nameOf(people.get(link.relatedContactId), aw("account.people.noName"));
  return aw(
    link.kind === "introduced_by" ? "account.people.introducedBy" : "account.people.reportsTo",
    {
      person: other,
    },
  );
}

export function People({ account, changes }: { account: Account; changes: AccountChanges }) {
  const [adding, setAdding] = useState(false);
  // Removing cannot be undone, so it asks first, as notes and commitments do (CR-139).
  const [removing, setRemoving] = useState<Relationship | null>(null);
  const people = peopleById(account);
  const total = people.size;
  const mayChange = useMayChangeAccount();
  return (
    <section className="ce-account__section" aria-labelledby="account-people">
      <div className="ce-account__head">
        <h3 id="account-people" className="ui-heading">
          {aw("account.people.title")}
        </h3>
        {total < 2 || !mayChange ? null : (
          <Button
            size="sm"
            variant="add"
            onClick={() => {
              changes.addRelationship.reset();
              setAdding(true);
            }}
          >
            {aw("account.people.add")}
          </Button>
        )}
      </div>
      {total === 0 ? (
        <EmptyState title={aw("account.people.emptyTitle")} text={aw("account.people.emptyText")} />
      ) : (
        account.people.map((group) => (
          <div key={group.domain ?? "none"} className="ce-account__group">
            <p className="ui-label">{group.domain ?? aw("account.people.noDomain")}</p>
            <ul className="ce-account__list">
              {group.people.map((person) => (
                <li key={person.id} className="ce-account__item">
                  <span className="ui-label">{nameOf(person, aw("account.people.noName"))}</span>
                  <span className="ui-small ce-account__meta">
                    {[person.title, person.email].filter((part) => part !== null).join(" · ")}
                  </span>
                  {account.relationships
                    .filter((link) => link.contactId === person.id)
                    .map((link) => (
                      <span key={link.id} className="ce-account__line ui-small">
                        {lineOf(link, people)}
                        <Button
                          size="sm"
                          variant="quiet"
                          hidden={!mayChange}
                          aria-label={aw("account.people.removeLink", {
                            line: lineOf(link, people),
                          })}
                          onClick={() => {
                            changes.removeRelationship.reset();
                            setRemoving(link);
                          }}
                        >
                          {aw("account.remove")}
                        </Button>
                      </span>
                    ))}
                  <PersonAttributes
                    contactId={person.id}
                    name={nameOf(person, aw("account.people.noName"))}
                    values={
                      account.attributes.contacts.find((each) => each.contactId === person.id)
                        ?.values ?? []
                    }
                  />
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      <Pending account={account} changes={changes} people={people} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={aw("account.removeTitle")}
        text={aw("account.removeText")}
        confirmLabel={aw("account.remove")}
        caution
        busy={changes.removeRelationship.isPending}
        problem={<ApiProblem area="account" error={changes.removeRelationship.error} />}
        onConfirm={() => {
          if (removing === null) return;
          changes.removeRelationship.mutate(
            { path: { id: account.companyId, relationshipId: removing.id } },
            {
              onSuccess: () => {
                setRemoving(null);
              },
            },
          );
        }}
      />
      {adding ? (
        <RelationshipDialog
          account={account}
          changes={changes}
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
    </section>
  );
}
