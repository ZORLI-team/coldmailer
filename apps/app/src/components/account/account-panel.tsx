/**
 * The account section (CR-124), on the company page and beside an inbox
 * thread: what anyone here has told the company first (so a salesperson
 * sees at once what was quoted, to whom), then the notes, the people by
 * domain with who introduced whom, and, on the company page, the
 * conversations. Its attributes (CR-127) follow what we have told it, and,
 * beside a thread, the attributes of the person written to. Commitments
 * suggested from sent mail wait under what we have told them until someone
 * keeps or dismisses them (CR-131). Everyone who may see the company shares it; what came
 * from a mailbox shows only to those who may read that mailbox.
 */
import { EmptyState, Loading, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useAges } from "../../lib/ages.ts";
import { AttributeValues } from "../attributes/attribute-values.tsx";
import { atw } from "../attributes/messages.ts";
import { ApiProblem } from "../problem/api-problem.tsx";
import { useAccountStyles } from "../../styles/screens/account.ts";
import { Commitments } from "./commitments.tsx";
import { aw } from "./messages.ts";
import { Notes } from "./notes.tsx";
import { People } from "./people.tsx";
import { Suggestions } from "./suggestions.tsx";
import { useAccount, useAccountChanges, type Account } from "./queries.ts";

function Conversations({ account }: { account: Account }) {
  const { age } = useAges();
  return (
    <section className="ce-account__section" aria-labelledby="account-threads">
      <h3 id="account-threads" className="ui-heading">
        {aw("account.threads.title")}
      </h3>
      {account.threads.length === 0 ? (
        <EmptyState
          title={aw("account.threads.emptyTitle")}
          text={aw("account.threads.emptyText")}
        />
      ) : (
        <ul className="ce-account__list">
          {account.threads.map((thread) => (
            <li key={thread.threadId} className="ce-account__item">
              <TextLink asChild>
                <Link to={APP_ROUTES.inbox} search={{ thread: thread.threadId }}>
                  {thread.subject.trim() === "" ? aw("account.threads.noSubject") : thread.subject}
                </Link>
              </TextLink>
              <span className="ui-small ce-account__meta">
                {[thread.participants.join(", "), age(thread.lastActivityAt)].join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export interface AccountPanelProps {
  companyId: string;
  /** Beside a thread: no conversations list, the thread is already open. */
  compact?: boolean;
  /** Beside a thread: the person written to, whose attributes show too (CR-127). */
  contact?: { id: string; name: string } | undefined;
}

export function AccountPanel({ companyId, compact = false, contact }: AccountPanelProps) {
  useAccountStyles();
  const account = useAccount(companyId);
  const changes = useAccountChanges();
  if (account.isPending) return <Loading shape="row" label={aw("account.loading")} />;
  if (account.isLoadingError) return <ApiProblem area="companies" error={account.error} />;
  return (
    <div className="ce-account" data-compact={compact ? "true" : undefined}>
      <Commitments account={account.data} changes={changes} />
      <Suggestions account={account.data} changes={changes} />
      <AttributeValues
        target="company"
        entityId={companyId}
        title={atw("attributes.company.title")}
      />
      {contact === undefined ? null : (
        <AttributeValues
          target="contact"
          entityId={contact.id}
          title={atw("attributes.contact.title", { name: contact.name })}
        />
      )}
      <Notes account={account.data} changes={changes} />
      <People account={account.data} changes={changes} />
      {compact ? null : <Conversations account={account.data} />}
    </div>
  );
}
