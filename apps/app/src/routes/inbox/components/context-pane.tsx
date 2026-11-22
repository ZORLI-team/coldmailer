/**
 * The context beside a thread (design/screens/Main.dc.html's company
 * panel): the company the prospect writes from (its name, team size and
 * place once imported, and the campaign holding it, CR-057), the contact
 * and who is in the thread, the mailbox it came to and how long it runs.
 * Before a company is known it says research appears once it is researched.
 */
import { EmptyState, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { t } from "../../../messages/index.ts";
import { useProspects, type InboxThread, type Mailbox } from "../queries.ts";
import { domainOf, messageTime } from "./format.ts";

export interface ContextPaneProps {
  thread: InboxThread;
  mailbox: Mailbox | undefined;
}

export function ContextDetails({ thread, mailbox }: ContextPaneProps) {
  const [first] = thread.participants;
  const prospects = useProspects([thread]);
  const contact = prospects.data?.contacts.find((each) => each.id === thread.contactId);
  const company = prospects.data?.companies.find(
    (each) => each.id === (thread.companyId ?? contact?.companyId),
  );
  const domain = first === undefined ? t("inbox.context.unknown") : domainOf(first);
  return (
    <>
      <div>
        <h2 className="ui-heading">{company?.name ?? company?.domain ?? domain}</h2>
        <p className="ui-small ce-inbox__muted">
          {company === undefined ? t("inbox.context.from") : company.domain}
        </p>
      </div>
      <dl className="ce-inbox__facts">
        {contact === undefined ? null : (
          <div>
            <dt>{t("inbox.context.contact")}</dt>
            <dd>
              {contact.title === null
                ? (contact.name ?? t("inbox.context.unknown"))
                : t("inbox.context.contactTitle", {
                    name: contact.name ?? t("inbox.context.unknown"),
                    title: contact.title,
                  })}
            </dd>
          </div>
        )}
        {company?.employees == null ? null : (
          <div>
            <dt>{t("inbox.context.teamSize")}</dt>
            <dd>{company.employees}</dd>
          </div>
        )}
        {company?.location == null ? null : (
          <div>
            <dt>{t("inbox.context.location")}</dt>
            <dd>{company.location}</dd>
          </div>
        )}
        {company === undefined ? null : (
          <div>
            <dt>{t("inbox.context.campaign")}</dt>
            <dd>
              {company.campaign === null ? (
                t("inbox.context.noCampaign")
              ) : (
                <TextLink asChild>
                  <Link to="/campaigns/$id" params={{ id: company.campaign.id }}>
                    {company.campaign.name}
                  </Link>
                </TextLink>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>{t("inbox.context.people")}</dt>
          <dd>
            {thread.participants.length === 0
              ? t("inbox.row.nobody")
              : thread.participants.join(", ")}
          </dd>
        </div>
        <div>
          <dt>{t("inbox.context.mailbox")}</dt>
          <dd>{mailbox?.address ?? t("inbox.context.unknown")}</dd>
        </div>
        <div>
          <dt>{t("inbox.context.messages")}</dt>
          <dd>{thread.messageCount}</dd>
        </div>
        <div>
          <dt>{t("inbox.context.lastActivity")}</dt>
          <dd>{messageTime(thread.lastActivityAt)}</dd>
        </div>
      </dl>
      {company === undefined ? (
        <EmptyState
          title={t("inbox.context.researchTitle")}
          text={t("inbox.context.researchText")}
        />
      ) : (
        <TextLink asChild standalone size="small">
          <Link to="/companies/$id" params={{ id: company.id }}>
            {t("inbox.context.openCompany", { company: company.name ?? company.domain })}
          </Link>
        </TextLink>
      )}
    </>
  );
}

export function ContextPane(props: ContextPaneProps) {
  return (
    <aside className="ce-inbox__context" aria-label={t("inbox.context.label")}>
      <ContextDetails {...props} />
    </aside>
  );
}
