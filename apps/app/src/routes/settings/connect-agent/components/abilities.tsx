/**
 * What an agent can do, and what stays a person's click (T-095; boards
 * ConnectAgent and MobileAgent). Every line is held to the API's MCP tools
 * by a unit test: the agent drafts, sets up and runs outreach, makes every
 * other update (CR-125), and never sends, launches, resumes or approves. On a phone both fold into a row each
 * (the board's "What stays with you"); the page's header already says it.
 */
import { Icon } from "@ce/ui";
import type { ReactNode } from "react";
import { useViewport } from "../../../../components/layout/viewport.ts";
import { aw, type AgentKey } from "./messages.ts";

export const CAN: readonly AgentKey[] = [
  "can.read",
  "can.draft",
  "can.setup",
  "can.import",
  "can.mailbox",
  "can.run",
  "can.settings",
  "can.more",
];

export const NEVER: readonly AgentKey[] = [
  "never.send",
  "never.launch",
  "never.password",
  "never.admin",
];

interface BoxProps {
  id: string;
  headingKey: AgentKey;
  tone: "plain" | "caution";
  folded: boolean;
  children: ReactNode;
}

function Box({ id, headingKey, tone, folded, children }: BoxProps) {
  const className = `ce-agent__card ce-agent__box ce-agent__box--${tone}`;
  if (folded)
    return (
      <details className={className}>
        <summary className="ui-label">
          {aw(headingKey)}
          <Icon name="openMenu" />
        </summary>
        {children}
      </details>
    );
  return (
    <section className={className} aria-labelledby={id}>
      <h2 id={id} className="ui-heading">
        {aw(headingKey)}
      </h2>
      {children}
    </section>
  );
}

export function Abilities() {
  const folded = useViewport() === "phone";
  return (
    <div className="ce-agent__side">
      <Box id="agent-can" headingKey="can.heading" tone="plain" folded={folded}>
        <ul className="ui-small ce-agent__list">
          {CAN.map((key) => (
            <li key={key}>{aw(key)}</li>
          ))}
        </ul>
      </Box>
      <Box id="agent-never" headingKey="never.heading" tone="caution" folded={folded}>
        <ul className="ui-small ce-agent__list">
          {NEVER.map((key) => (
            <li key={key}>{aw(key)}</li>
          ))}
        </ul>
        <p className="ui-small">{aw("never.link")}</p>
        <p className="ui-small">{aw("never.see")}</p>
      </Box>
    </div>
  );
}
