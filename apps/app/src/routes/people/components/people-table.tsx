/**
 * The people, newest first (CR-204): who, at which company, where they are
 * and why, in which campaign, and the way to where a person acts on it.
 */
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStack,
  TextLink,
} from "@ce/ui";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useApiClient } from "@ce/client";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { bulkAction, BulkBar } from "../../../components/bulk/bulk-bar.tsx";
import type { EveryPage } from "../../../components/bulk/select-every.tsx";
import { PickAllHead, PickCell } from "../../../components/bulk/pick.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useSelection, type Selection } from "../../../lib/selection.ts";
import { PersonPlaceLine } from "../../../components/places/person-place.tsx";
import type { PersonPlace } from "../../../components/places/reasons.ts";
import { useWaitingLine } from "../../../components/waiting/waiting.ts";
import { pew, type PeopleWord } from "./messages.ts";

const whoOf = (person: PersonPlace) => person.name ?? person.email ?? pew("people.noName");

/** The one place where someone can act on this person now, if there is one. */
function Action({ person }: { person: PersonPlace }) {
  const { stage, reason, contactId, taskId, campaignId, sequenceId } = person;
  const named = (word: PeopleWord): { "aria-label": string; children: ReactNode } => ({
    "aria-label": pew("people.openFor", { action: pew(word), who: whoOf(person) }),
    children: pew(word),
  });
  let link = null;
  if (stage === "in_review" && reason !== "private_persona" && contactId !== null)
    link = (
      <Link
        to={APP_ROUTES.review}
        search={{ contact: contactId }}
        {...named("people.open.review")}
      />
    );
  else if (taskId !== null)
    link = <Link to={APP_ROUTES.tasks} search={{ task: taskId }} {...named("people.open.task")} />;
  else if (stage === "replied" || (stage === "paused" && reason === "reply"))
    link = <Link to={APP_ROUTES.inbox} {...named("people.open.inbox")} />;
  else if (person.needsALook && campaignId !== null)
    link = (
      <Link
        to={APP_ROUTES.campaign}
        params={{ id: campaignId }}
        {...named("people.open.campaign")}
      />
    );
  else if (person.needsALook && sequenceId !== null)
    link = (
      <Link
        to={APP_ROUTES.sequence}
        params={{ id: sequenceId }}
        {...named("people.open.sequence")}
      />
    );
  if (link === null) return null;
  return (
    <TextLink asChild size="small">
      {link}
    </TextLink>
  );
}

/** Never emailing the ticked people again, as one person's do-not-contact does. */
function PeopleBar({
  selection,
  pages,
}: {
  selection: Selection<PersonPlace>;
  pages: EveryPage<PersonPlace> | undefined;
}) {
  const client = useApiClient();
  return (
    <BulkBar
      selection={selection}
      nameOf={whoOf}
      area="campaigns"
      refresh={["listPeople", "countPlaces", "listReviewQueue"]}
      {...(pages === undefined ? {} : { pages })}
      actions={[
        bulkAction<PersonPlace>({
          label: pew("people.bulk.never"),
          confirm: (count) => ({
            title: pew("people.bulk.neverTitle", { count }),
            text: pew("people.bulk.neverText"),
          }),
          run: ({ email }) => client.call("suppressPerson", { body: { email: email ?? "" } }),
          done: (count) => pew("people.bulk.neverDone", { count }),
        }),
      ]}
    />
  );
}

export function PeopleTable({
  people,
  pages,
  end,
}: {
  people: readonly PersonPlace[];
  /** The list's pages, when there are more than these people. */
  pages?: EveryPage<PersonPlace>;
  /** The way to the next page. */
  end?: ReactNode;
}) {
  const waitingLine = useWaitingLine();
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const selection = useSelection(
    people,
    ({ id }) => id,
    ({ email }) => email !== null,
  );
  return (
    <>
      <Table end={end}>
        <TableCaption>{pew("people.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            {may ? <PickAllHead selection={selection} /> : null}
            <TableHead>{pew("people.column.person")}</TableHead>
            <TableHead>{pew("people.column.company")}</TableHead>
            <TableHead>{pew("people.column.place")}</TableHead>
            <TableHead>{pew("people.column.campaign")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {people.map((person) => (
            <TableRow key={person.id} aria-selected={selection.has(person) || undefined}>
              {may ? <PickCell selection={selection} row={person} name={whoOf(person)} /> : null}
              <TableCell>
                <TableStack
                  primary={person.name ?? pew("people.noName")}
                  secondary={person.email ?? pew("people.noEmail")}
                />
              </TableCell>
              <TableCell>
                {person.companyId === null ? (
                  pew("people.noCompany")
                ) : (
                  <TextLink asChild>
                    <Link to={APP_ROUTES.company} params={{ id: person.companyId }}>
                      {person.companyName}
                    </Link>
                  </TextLink>
                )}
              </TableCell>
              <TableCell>
                <PersonPlaceLine person={person} waitingLine={waitingLine} />
                <Action person={person} />
              </TableCell>
              <TableCell>
                {person.campaignId === null ? (
                  pew("people.noCampaign")
                ) : (
                  <TextLink asChild>
                    <Link to={APP_ROUTES.campaign} params={{ id: person.campaignId }}>
                      {person.campaignName}
                    </Link>
                  </TextLink>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <PeopleBar selection={selection} pages={pages} />
    </>
  );
}
