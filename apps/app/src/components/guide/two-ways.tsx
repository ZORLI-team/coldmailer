/**
 * An empty state that offers both ways (T-092, CR-114; boards Patterns and
 * Campaigns): the action here, and the prompt for an agent. Nothing an agent
 * does from the prompt sends email; the prompt says so.
 */
import { EmptyState } from "@ce/ui";
import type { ReactNode } from "react";
import { AgentPrompt } from "./agent-prompt.tsx";
import "../../styles/screens/guide.css";

export interface TwoWaysProps {
  title: ReactNode;
  /** Why it matters, in one sentence. */
  text?: ReactNode;
  /** The one action here: a Button, or a link styled as one. */
  action: ReactNode;
  /** The exact prompt for an agent. */
  prompt: string;
  /** Said above the prompt, where it comes after the action and not in its place. */
  promptLabel?: string | undefined;
  headingLevel?: 2 | 3;
}

export function TwoWays({
  title,
  text,
  action,
  prompt,
  promptLabel,
  headingLevel = 2,
}: TwoWaysProps) {
  return (
    <div className="ce-two-ways">
      <EmptyState
        title={title}
        text={text}
        headingLevel={headingLevel}
        action={<div className="ce-two-ways__action">{action}</div>}
      />
      <AgentPrompt prompt={prompt} look="compact" label={promptLabel} />
    </div>
  );
}
