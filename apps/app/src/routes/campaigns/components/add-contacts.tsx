/**
 * Adding contacts to a campaign at any time, also while it runs (CR-175):
 * add one person or import a CSV, then get their first emails written.
 * People at companies researched already are listed, and their emails come
 * from that research; companies new to the persona are researched here too.
 * Every first email waits in Review, where a person enrols the contact.
 */
import { MAX_CONTACTS_PER_COMPANY, NEW_PEOPLE_WAIT_MINUTES } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import { MS_PER_MINUTE } from "@ce/core/time";
import { CAMPAIGNS_LAUNCH, OFFERS_UPDATE } from "@ce/core/permissions";
import { Button, Loading, Notice, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../lib/access.ts";
import { ResearchBody } from "../../review/components/research/research-body.tsx";
import { usePersonaResearch } from "../../review/queries.ts";
import { useFirstEmails, useNewPeople, type Campaign, type NewPerson } from "../queries.ts";
import { AddPersonDialog } from "./add-person.tsx";
import { lw } from "./messages.ts";
import "../../../styles/screens/campaigns.css";

function PersonRow({ person }: { person: NewPerson }) {
  return (
    <li>
      <span className="ui-label">{person.name ?? person.email ?? lw("campaigns.add.noName")}</span>{" "}
      <span className="ui-small ce-campaign-add__muted">
        {person.title === null
          ? person.companyName
          : lw("campaigns.add.at", { title: person.title, company: person.companyName })}
      </span>
      {person.blocked === null ? null : (
        <p className="ui-small ce-campaign-add__muted">
          {lw("campaigns.add.full", {
            company: person.companyName,
            count: MAX_CONTACTS_PER_COMPANY,
          })}
        </p>
      )}
    </li>
  );
}

function NewPeople({ campaign }: { campaign: Campaign }) {
  const mayWrite = useHolds(OFFERS_UPDATE) !== false;
  const [asked, setAsked] = useState<readonly string[]>([]);
  const [slow, setSlow] = useState(false);
  const write = useFirstEmails();
  const people = useNewPeople(campaign.persona.id, asked.length > 0 && !slow);
  useEffect(() => {
    if (asked.length === 0) return;
    const timer = setTimeout(() => {
      setSlow(true);
    }, NEW_PEOPLE_WAIT_MINUTES * MS_PER_MINUTE);
    return () => {
      clearTimeout(timer);
    };
  }, [asked]);

  if (people.isPending) return <Loading shape="row" label={lw("campaigns.add.loading")} />;
  // A campaign may target a teammate's personal persona, whose people only they see.
  if (people.isError)
    return people.error.code === "persona.not_found" ? null : (
      <ApiProblem area="review" error={people.error} />
    );
  const { items, more } = people.data;
  if (items.length === 0) return null;
  const waiting = items.filter((person) => asked.includes(person.contactId)).length;
  const ready = items.filter(
    (person) => person.blocked === null && (slow || !asked.includes(person.contactId)),
  );
  const start = () => {
    write.mutate(
      {
        path: { id: campaign.persona.id },
        body: { contactIds: ready.map((person) => person.contactId) },
      },
      {
        onSuccess: ({ requested }) => {
          setSlow(false);
          setAsked(slow ? requested : [...asked, ...requested]);
        },
      },
    );
  };
  return (
    <section className="ce-campaign-add__part" aria-labelledby="new-people-title">
      <h3 id="new-people-title" className="ui-heading">
        {lw("campaigns.add.newPeople")}
      </h3>
      <p className="ui-small ce-campaign-add__muted">
        {lw("campaigns.add.newPeopleText", { persona: campaign.persona.name ?? "" })}
      </p>
      <ul className="ce-campaign-add__people">
        {items.map((person) => (
          <PersonRow key={person.contactId} person={person} />
        ))}
      </ul>
      {more ? <p className="ui-small">{lw("campaigns.add.more")}</p> : null}
      {waiting === 0 ? null : slow ? (
        <Notice tone="caution" role="status" title={lw("campaigns.add.slow", { count: waiting })} />
      ) : (
        <p className="ui-body" role="status">
          {lw("campaigns.add.writing", { count: waiting })}
        </p>
      )}
      {ready.length === 0 || !mayWrite ? null : (
        <div className="ce-campaign__actions">
          <Button
            variant="primary"
            busy={write.isPending}
            disabled={write.isPending}
            onClick={start}
          >
            {lw("campaigns.add.write", { count: ready.length })}
          </Button>
          <span className="ui-small ce-campaign-add__muted">{lw("campaigns.add.cost")}</span>
        </div>
      )}
      <ApiProblem area="review" error={write.error} />
    </section>
  );
}

/** Research for companies the persona has not read, while there are any or a request runs. */
function NewCompanies({ personaId }: { personaId: string }) {
  const research = usePersonaResearch(personaId);
  if (!research.isSuccess) return null;
  if (research.data.waiting === 0 && research.data.batch?.status !== "running") return null;
  return (
    <section className="ce-campaign-add__part" aria-labelledby="new-companies-title">
      <h3 id="new-companies-title" className="ui-heading">
        {lw("campaigns.add.newCompanies")}
      </h3>
      <p className="ui-small ce-campaign-add__muted">{lw("campaigns.add.newCompaniesText")}</p>
      <ResearchBody personaId={personaId} />
    </section>
  );
}

export function AddContacts({ campaign }: { campaign: Campaign }) {
  const mayAdd = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const [adding, setAdding] = useState(false);
  return (
    <section className="ce-campaign-add" aria-labelledby="add-contacts-title">
      <h2 id="add-contacts-title" className="ui-title">
        {lw("campaigns.add.heading")}
      </h2>
      <p className="ui-body">
        {lw("campaigns.add.text")}{" "}
        <TextLink asChild>
          <Link to={APP_ROUTES.review}>{lw("campaigns.add.review")}</Link>
        </TextLink>
      </p>
      {mayAdd ? (
        <div className="ce-campaign__actions">
          <Button
            onClick={() => {
              setAdding(true);
            }}
          >
            {lw("campaigns.add.person")}
          </Button>
          <Button asChild>
            <Link to={APP_ROUTES.importCompanies}>{lw("campaigns.add.import")}</Link>
          </Button>
        </div>
      ) : null}
      <NewPeople campaign={campaign} />
      <NewCompanies personaId={campaign.persona.id} />
      {adding ? (
        <AddPersonDialog
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
    </section>
  );
}
