/**
 * The context beside a thread (design/screens/Main.dc.html's company
 * panel): the company the prospect writes from (its name, team size and
 * place once imported, and the campaign holding it, CR-057), the contact
 * and who is in the thread, the mailbox it came to and how long it runs,
 * then the company's account (CR-124): what anyone here has told it, notes
 * and who introduced whom, so a reply stays consistent, with the attributes
 * of the company and the contact (CR-127). Before a company is
 * known it says research appears once it is researched.
 */
import { EmptyState, TextLink } from "@ce/ui";
import { APP_ROUTES } from "@ce/core/app-routes";
import { TheirTime } from "../../../components/time-zone/own-time.tsx";
import { useAges } from "../../../lib/ages.ts";
import { AccountPanel } from "../../../components/account/account-panel.tsx";
import { Link } from "@tanstack/react-router";
import { iw } from "./messages.ts";
import { useProspects, type InboxThread, type Mailbox } from "../queries.ts";
import { domainOf } from "./format.ts";

export interface ContextPaneProps {
  thread: InboxThread;
  mailbox: Mailbox | undefined;
}

export function ContextDetails({ thread, mailbox }: ContextPaneProps) {
  const { moment } = useAges();
  const [first] = thread.participants;
  const prospects = useProspects([thread]);
  const contact = prospects.data?.contacts.find((each) => each.id === thread.contactId);
  const company = prospects.data?.companies.find(
    (each) => each.id === (thread.companyId ?? contact?.companyId),
  );
  const domain = first === undefined ? iw("inbox.context.unknown") : domainOf(first);
  return (
    <>
      <div>
        <h2 className="ui-heading">{company?.name ?? company?.domain ?? domain}</h2>
        <p className="ui-small ce-inbox__muted">
          {company === undefined ? iw("inbox.context.from") : company.domain}
        </p>
      </div>
      <dl className="ce-inbox__facts">
        {contact === undefined ? null : (
          <div>
            <dt>{iw("inbox.context.contact")}</dt>
            <dd>
              {contact.title === null
                ? (contact.name ?? iw("inbox.context.unknown"))
                : iw("inbox.context.contactTitle", {
                    name: contact.name ?? iw("inbox.context.unknown"),
                    title: contact.title,
                  })}
            </dd>
          </div>
        )}
        {contact?.timeZone == null ? null : (
          <div>
            <dt>{iw("inbox.context.theirTime")}</dt>
            <dd>
              <TheirTime zone={contact.timeZone} />
            </dd>
          </div>
        )}
        {company?.employees == null ? null : (
          <div>
            <dt>{iw("inbox.context.teamSize")}</dt>
            <dd>{company.employees}</dd>
          </div>
        )}
        {company?.location == null ? null : (
          <div>
            <dt>{iw("inbox.context.location")}</dt>
            <dd>{company.location}</dd>
          </div>
        )}
        {company === undefined ? null : (
          <div>
            <dt>{iw("inbox.context.campaign")}</dt>
            <dd>
              {company.campaign === null ? (
                iw("inbox.context.noCampaign")
              ) : (
                <TextLink asChild>
                  <Link to={APP_ROUTES.campaign} params={{ id: company.campaign.id }}>
                    {company.campaign.name}
                  </Link>
                </TextLink>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>{iw("inbox.context.people")}</dt>
          <dd>
            {thread.participants.length === 0
              ? iw("inbox.row.nobody")
              : thread.participants.join(", ")}
          </dd>
        </div>
        <div>
          <dt>{iw("inbox.context.mailbox")}</dt>
          <dd>{mailbox?.address ?? iw("inbox.context.unknown")}</dd>
        </div>
        <div>
          <dt>{iw("inbox.context.messages")}</dt>
          <dd>{thread.messageCount}</dd>
        </div>
        <div>
          <dt>{iw("inbox.context.lastActivity")}</dt>
          <dd>{moment(thread.lastActivityAt)}</dd>
        </div>
      </dl>
      {company === undefined ? (
        <EmptyState
          title={iw("inbox.context.researchTitle")}
          text={iw("inbox.context.researchText")}
        />
      ) : (
        <>
          <TextLink asChild standalone size="small">
            <Link to={APP_ROUTES.company} params={{ id: company.id }}>
              {iw("inbox.context.openCompany", { company: company.name ?? company.domain })}
            </Link>
          </TextLink>
          <h2 className="ui-heading">{iw("inbox.context.account")}</h2>
          <AccountPanel
            companyId={company.id}
            compact
            contact={
              contact === undefined
                ? undefined
                : { id: contact.id, name: contact.name ?? iw("inbox.context.unknown") }
            }
          />
        </>
      )}
    </>
  );
}

export function ContextPane(props: ContextPaneProps) {
  return (
    <aside className="ce-inbox__context" aria-label={iw("inbox.context.label")}>
      <ContextDetails {...props} />
    </aside>
  );
}
