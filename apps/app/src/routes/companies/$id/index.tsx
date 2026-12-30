/**
 * `/companies/$id` (F-036; T-047): one company, with what its import named
 * (domain, team size, industry, location) and the people known there, each
 * with their title, address and time zone, each of which can be corrected
 * (CR-163), then its account (CR-124): what
 * anyone here has told the company, notes, who introduced whom and the
 * conversations, and its timeline (CR-131): who said what to whom, newest
 * first, and the site signals its latest research saw (CR-141). It says where
 * the company and each person there stands, and why (CR-204),
 * and what came of writing to them (CR-255).
 */
import {
  Button,
  EmptyState,
  Loading,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextLink,
} from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useAges } from "../../../lib/ages.ts";
import { BackLink, PageHeader } from "../../../components/layout/page-header.tsx";
import { ArchiveControl } from "../../../components/archive-control.tsx";
import { t } from "../../../messages/index.ts";
import { cow } from "../components/messages.ts";
import { PersonDialog } from "../components/person-dialog.tsx";
import { OwnSignalsSeen, SiteSignals } from "../components/site-signals.tsx";
import { Wins } from "../components/wins.tsx";
import { useCompaniesStyles } from "../../../styles/screens/companies.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { TimeZoneText } from "../../../components/time-zone/time-zone-text.tsx";
import { CompanyPlaceChip } from "../../../components/places/company-place.tsx";
import { PersonPlaceLine } from "../../../components/places/person-place.tsx";
import { usePeopleAt } from "../../../components/places/queries.ts";
import { whyCompany } from "../../../components/places/reasons.ts";
import { useWaitingLine } from "../../../components/waiting/waiting.ts";
import { AccountPanel } from "../../../components/account/account-panel.tsx";
import { Timeline } from "../../../components/account/timeline.tsx";
import { useHolds } from "../../../lib/access.ts";
import { useCompany, type Company, type Person } from "../queries.ts";

export const Route = createFileRoute("/companies/$id/")({
  component: CompanyScreen,
});

function facts(company: Company): string {
  return [
    company.domain,
    company.employees === null ? null : cow("companies.size", { employees: company.employees }),
    company.industry,
    company.location,
    whyCompany(company.place),
  ]
    .filter((part): part is string => part !== null)
    .join(", ");
}

/** Someone without an address (CR-172): where they were found, and a shared inbox to choose. */
function AddressNeeded({ person, onUse }: { person: Person; onUse?: (address: string) => void }) {
  const { foundOn, sharedAddress } = person;
  const page = foundOn === null ? null : new URL(foundOn);
  return (
    <>
      <StatusChip tone="waiting">{cow("companies.people.noEmail")}</StatusChip>
      {page === null ? null : (
        <span className="ce-companies__secondary ui-small">
          <TextLink href={page.href} external externalHint={t("link.newTab")}>
            {cow("companies.people.foundOn", { page: `${page.host}${page.pathname}` })}
          </TextLink>
        </span>
      )}
      {sharedAddress === null ? null : (
        <span className="ce-companies__secondary ui-small">
          {cow("companies.people.sharedOffer", { address: sharedAddress })}
        </span>
      )}
      {sharedAddress === null || onUse === undefined ? null : (
        <Button
          size="sm"
          onClick={() => {
            onUse(sharedAddress);
          }}
        >
          {cow("companies.people.sharedUse", {
            name: person.name ?? cow("companies.people.noName"),
          })}
        </Button>
      )}
    </>
  );
}

function People({ company }: { company: Company }) {
  const mayEdit = useHolds(CAMPAIGNS_LAUNCH) === true;
  const places = usePeopleAt(company.id);
  const waitingLine = useWaitingLine();
  const [editing, setEditing] = useState<{ person: Person; address?: string } | null>(null);
  if (company.people.length === 0)
    return (
      <EmptyState
        title={cow("companies.people.emptyTitle")}
        text={cow("companies.people.emptyText")}
      />
    );
  return (
    <>
      <Table>
        <TableCaption>{cow("companies.people.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{cow("companies.people.name")}</TableHead>
            <TableHead>{cow("companies.people.email")}</TableHead>
            <TableHead>{cow("companies.people.place")}</TableHead>
            <TableHead>{cow("companies.people.timeZone")}</TableHead>
            {mayEdit ? <TableHead aria-label={cow("companies.people.actions")} /> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {company.people.map((person) => {
            const place = places.get(person.id);
            return (
              <TableRow key={person.id}>
                <TableCell>
                  <span className="ui-label">{person.name ?? cow("companies.people.noName")}</span>
                  {person.title === null ? null : (
                    <span className="ce-companies__secondary ui-small">{person.title}</span>
                  )}
                </TableCell>
                <TableCell>
                  {person.email === null ? (
                    <AddressNeeded
                      person={person}
                      {...(mayEdit
                        ? {
                            onUse: (address: string) => {
                              setEditing({ person, address });
                            },
                          }
                        : {})}
                    />
                  ) : (
                    <TextLink href={`mailto:${person.email}`}>{person.email}</TextLink>
                  )}
                </TableCell>
                <TableCell>
                  {place === undefined ? null : (
                    <PersonPlaceLine person={place} waitingLine={waitingLine} />
                  )}
                </TableCell>
                <TableCell>
                  {person.timeZone === null ? (
                    cow("companies.people.noTimeZone")
                  ) : (
                    <TimeZoneText
                      zone={person.timeZone}
                      className="ce-companies__secondary ui-small"
                    />
                  )}
                </TableCell>
                {mayEdit ? (
                  <TableCell>
                    <Button
                      size="sm"
                      aria-label={cow("companies.people.editNamed", {
                        name: person.name ?? person.email ?? cow("companies.people.noName"),
                      })}
                      onClick={() => {
                        setEditing({ person });
                      }}
                    >
                      {cow("companies.people.edit")}
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {editing === null ? null : (
        <PersonDialog
          key={editing.person.id}
          person={editing.person}
          address={editing.address}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

/** Who research named and did not save, and why (CR-257). */
function NotSaved({ people }: { people: Company["peopleNotSaved"] }) {
  if (people.length === 0) return null;
  return (
    <section aria-labelledby="not-saved-title">
      <h3 id="not-saved-title" className="ui-label">
        {cow("companies.people.notSaved")}
      </h3>
      <ul className="ui-small">
        {people.map(({ name, title, reason }) => (
          <li key={name}>
            {cow(`companies.people.notSaved.${reason}`, {
              name: title === null ? name : `${name}, ${title}`,
              count: MAX_CONTACTS_PER_COMPANY,
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The latest meeting someone there booked (CR-158). */
function MeetingChip({ meeting }: { meeting: Company["meeting"] }) {
  const { moment } = useAges();
  if (meeting === null) return null;
  return (
    <StatusChip tone="positive">
      {meeting.startsAt === null
        ? cow("companies.meeting")
        : cow("companies.meetingAt", { when: moment(meeting.startsAt) })}
    </StatusChip>
  );
}

function CompanyScreen() {
  useCompaniesStyles();
  const { id } = Route.useParams();
  const company = useCompany(id);
  const back = <Link to={APP_ROUTES.companies}>{cow("companies.back")}</Link>;
  let body;
  if (company.isPending) body = <Loading shape="page" label={cow("companies.loadingOne")} />;
  else if (company.isLoadingError) body = <ApiProblem area="companies" error={company.error} />;
  else
    body = (
      <>
        <PageHeader
          back={back}
          title={company.data.name ?? company.data.domain}
          text={facts(company.data)}
          actions={
            <>
              <MeetingChip meeting={company.data.meeting} />
              <CompanyPlaceChip place={company.data.place} />
              <ArchiveControl
                kind="company"
                id={id}
                name={company.data.name ?? company.data.domain}
                archivedAt={company.data.archivedAt}
              />
            </>
          }
        />
        <h2 className="ui-heading">{cow("companies.signals.title")}</h2>
        <p className="ce-companies__secondary ui-small">{cow("companies.signals.text")}</p>
        <SiteSignals signals={company.data.siteSignals} />
        <OwnSignalsSeen signals={company.data.ownSignals} />
        <h2 className="ui-heading">{cow("companies.account.title")}</h2>
        <AccountPanel companyId={id} />
        <h2 className="ui-heading">{cow("companies.people.title")}</h2>
        <People company={company.data} />
        <NotSaved people={company.data.peopleNotSaved} />
        <Wins company={company.data} />
        <Timeline companyId={id} />
      </>
    );
  return (
    <div className="ce-app-page">
      {company.isSuccess ? null : <BackLink>{back}</BackLink>}
      {body}
    </div>
  );
}
