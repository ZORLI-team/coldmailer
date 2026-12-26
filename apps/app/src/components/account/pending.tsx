/**
 * Colleagues someone at the company named who are not contacts yet
 * (CR-130), under People: who named them, and a way to remove one. Each is
 * linked as soon as someone with that name writes in, research finds them
 * or an import adds them.
 */
import { Button } from "@ce/ui";
import { useState } from "react";
import { ConfirmDialog } from "../confirm-dialog.tsx";
import { ApiProblem } from "../problem/api-problem.tsx";
import { aw } from "./messages.ts";
import {
  nameOf,
  useMayChangeAccount,
  type Account,
  type AccountChanges,
  type Introduction,
  type Person,
} from "./queries.ts";

function pendingLineOf(introduction: Introduction, people: Map<string, Person>): string {
  return aw("account.people.pending", {
    person: nameOf(people.get(introduction.introducedBy), aw("account.people.noName")),
    name: introduction.name,
  });
}

export function Pending({
  account,
  changes,
  people,
}: {
  account: Account;
  changes: AccountChanges;
  people: Map<string, Person>;
}) {
  // Removing cannot be undone, so it asks first, as notes and commitments do (CR-139).
  const [removing, setRemoving] = useState<Introduction | null>(null);
  const mayChange = useMayChangeAccount();
  if (account.introductions.length === 0) return null;
  return (
    <div className="ce-account__group">
      <p className="ui-label">{aw("account.people.pendingTitle")}</p>
      <p className="ui-small ce-account__meta">{aw("account.people.pendingText")}</p>
      <ul className="ce-account__list">
        {account.introductions.map((introduction) => {
          const line = pendingLineOf(introduction, people);
          return (
            <li
              key={`${introduction.introducedBy}:${introduction.name}`}
              className="ce-account__item"
            >
              <span className="ce-account__line ui-small">
                {line}
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label={aw("account.people.removeLink", { line })}
                  hidden={!mayChange}
                  disabled={changes.removeIntroduction.isPending}
                  onClick={() => {
                    changes.removeIntroduction.reset();
                    setRemoving(introduction);
                  }}
                >
                  {aw("account.remove")}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={aw("account.removeTitle")}
        text={aw("account.removeText")}
        confirmLabel={aw("account.remove")}
        caution
        busy={changes.removeIntroduction.isPending}
        problem={<ApiProblem area="account" error={changes.removeIntroduction.error} />}
        onConfirm={() => {
          if (removing === null) return;
          changes.removeIntroduction.mutate(
            {
              path: {
                id: account.companyId,
                introducedBy: removing.introducedBy,
                name: removing.name,
              },
            },
            {
              onSuccess: () => {
                setRemoving(null);
              },
            },
          );
        }}
      />
    </div>
  );
}
