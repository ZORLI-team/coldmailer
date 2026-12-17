/**
 * The persona builder's layout (design/screens/Persona.dc.html): the
 * agent's chat beside the persona, wrapping to the chat above it on
 * narrow screens.
 */
import type { ReactNode } from "react";
import "../../../../styles/screens/agent-chat.css";

export function AgentLayout({ chat, children }: { chat: ReactNode; children: ReactNode }) {
  return (
    <div className="ce-agent-layout">
      {chat}
      <div className="ce-agent-layout__main">{children}</div>
    </div>
  );
}
