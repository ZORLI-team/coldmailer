/**
 * The chat with the persona agent beside the persona editor (AC-F034-3,
 * design/screens/Persona.dc.html's left pane): the person describes who
 * they sell to, the agent reads the product's pages and changes the
 * persona, and its draft fills the editor for the person to check and
 * save. Each message carries the persona as the editor holds it now.
 * Loading, empty and error states (CL-UI-04).
 */
import { Button, Field, Input, Skeleton } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { pew } from "../messages.ts";
import type { PersonaDraft } from "../draft.ts";
import type { PersonaInput } from "../../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { ChatMessageItem } from "./chat-message.tsx";
import { draftOfAgent } from "./convert.ts";
import { useAgentChanges, useAgentConversation, type Conversation } from "./queries.ts";
import "../../../../styles/screens/agent-chat.css";

export interface AgentChatProps {
  /** The persona's id, or `new` for one not saved yet. */
  personaKey: string;
  /** The persona as the editor holds it now. */
  draftNow: () => PersonaInput;
  /** The agent changed the persona: its draft, for the editor. */
  onDraft: (draft: PersonaDraft) => void;
}

function Messages({ conversation }: { conversation: Conversation }) {
  if (conversation.messages.length === 0)
    return <p className="ui-body ce-agent-chat__empty">{pew("personas.agent.empty")}</p>;
  return (
    <ol className="ce-agent-chat__messages" aria-label={pew("personas.agent.messages")}>
      {conversation.messages.map((message) => (
        <ChatMessageItem key={message.number} message={message} />
      ))}
    </ol>
  );
}

export function AgentChat({ personaKey, draftNow, onDraft }: AgentChatProps) {
  const conversation = useAgentConversation(personaKey);
  const changes = useAgentChanges(personaKey);
  const [text, setText] = useState("");
  const sending = changes.send.isPending;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (text.trim() === "" || sending) return;
    changes.send.mutate(
      { path: { id: personaKey }, body: { text: text.trim(), draft: draftNow() } },
      {
        onSuccess: (answer) => {
          setText("");
          const last = answer.messages.at(-1);
          if (answer.draft !== null && last !== undefined && last.changed.length > 0)
            onDraft(draftOfAgent(answer.draft));
        },
      },
    );
  };
  let body;
  if (conversation.isPending)
    body = <Skeleton shape="row" aria-label={pew("personas.agent.loading")} />;
  else if (conversation.isError)
    body = <ApiProblem area="personaAgent" error={conversation.error} />;
  else body = <Messages conversation={conversation.data} />;
  const started = (conversation.data?.messages.length ?? 0) > 0;
  return (
    <section className="ce-agent-chat" aria-label={pew("personas.agent.label")}>
      <div className="ce-agent-chat__head">
        <h2 className="ui-title">{pew("personas.agent.heading")}</h2>
        <p className="ui-small ce-agent-chat__muted">{pew("personas.agent.text")}</p>
      </div>
      <div className="ce-agent-chat__body">
        {body}
        {sending ? (
          <p className="ui-small ce-agent-chat__muted" role="status">
            {pew("personas.agent.thinking")}
          </p>
        ) : null}
        <ApiProblem area="personaAgent" error={changes.send.error ?? changes.reset.error} />
      </div>
      <form
        className="ce-agent-chat__form"
        aria-label={pew("personas.agent.formLabel")}
        onSubmit={submit}
        noValidate
      >
        <Field label={pew("personas.agent.message")}>
          <Input
            value={text}
            placeholder={pew("personas.agent.placeholder")}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </Field>
        <div className="ce-agent-chat__actions">
          <Button
            busy={sending}
            type="submit"
            variant="primary"
            disabled={sending || text.trim() === ""}
          >
            {pew("personas.agent.send")}
          </Button>
          {started ? (
            <Button
              disabled={sending || changes.reset.isPending}
              onClick={() => {
                changes.reset.mutate({ path: { id: personaKey } });
              }}
            >
              {pew("personas.agent.reset")}
            </Button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
