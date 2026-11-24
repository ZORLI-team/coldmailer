/**
 * One message of the conversation with the persona agent: the person's in
 * a bubble on the right, the agent's as text with the pages it read and
 * the parts of the persona it changed (design/screens/Persona.dc.html).
 * Everything the agent wrote is shown as text.
 */
import { TextLink } from "@ce/ui";
import { t } from "../../../../messages/index.ts";
import { pew, type PersonasWord } from "../messages.ts";
import type { ChatMessage } from "./queries.ts";

const PART_NAMES: Readonly<Record<ChatMessage["changed"][number], PersonasWord>> = {
  name: "personas.editor.name",
  titles: "personas.titles.legend",
  seniority: "personas.seniority.legend",
  companies: "personas.companies.legend",
  signals: "personas.signals.legend",
  keywords: "personas.keywords.legend",
  negatives: "personas.negatives.legend",
  pains: "personas.pains.legend",
  disqualifiers: "personas.disqualifiers.legend",
  research: "personas.research.legend",
};

export function ChatMessageItem({ message }: { message: ChatMessage }) {
  if (message.from === "person")
    return (
      <li className="ce-agent-chat__said">
        <span className="sr-only">{pew("personas.agent.you")}</span>
        {message.text}
      </li>
    );
  return (
    <li className="ce-agent-chat__answer">
      <span className="sr-only">{pew("personas.agent.name")}</span>
      <p className="ui-body">{message.text}</p>
      {message.pages.length === 0 ? null : (
        <div className="ce-agent-chat__meta">
          <p className="ui-small">{pew("personas.agent.read", { count: message.pages.length })}</p>
          <ul className="ce-agent-chat__pages">
            {message.pages.map((page) => (
              <li key={page.url} className="ui-small">
                <TextLink href={page.url} external externalHint={t("link.newTab")}>
                  {page.title ?? page.url}
                </TextLink>
              </li>
            ))}
          </ul>
        </div>
      )}
      {message.changed.length === 0 ? null : (
        <p className="ui-small ce-agent-chat__meta">
          {pew("personas.agent.changed", {
            parts: message.changed.map((part) => pew(PART_NAMES[part])).join(", "),
          })}
        </p>
      )}
    </li>
  );
}
