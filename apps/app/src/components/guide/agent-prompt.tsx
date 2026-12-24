/**
 * "Do it with your agent" (T-092, CR-114; boards Patterns, Main and
 * Campaigns): the exact prompt to paste into an AI agent connected over MCP,
 * with Copy, and the rule that stays true whatever the prompt says: an agent
 * never sends email, launches a campaign or approves anything; a person
 * clicks those here. Every prompt asks only for what the MCP tools do
 * (docs/self-hosting/connect-an-agent.md).
 */
import { Button, cn, toast } from "@ce/ui";
import { useId } from "react";
import { gt } from "./messages.ts";
import "../../styles/screens/guide.css";

export interface AgentPromptProps {
  prompt: string;
  /** "full": a heading and the agent's limits; "compact": one "Or ask your agent" line. */
  look?: "full" | "compact";
  /** The compact line's own words. */
  label?: string | undefined;
  /** The heading level that fits the page outline, for the full look. */
  headingLevel?: 2 | 3;
  className?: string;
}

/** Copies a text and says whether it was copied. */
export function copyText(text: string, copied: string, failed: string): void {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  if (clipboard === undefined) {
    toast(failed);
    return;
  }
  void clipboard.writeText(text).then(
    () => {
      toast(copied);
    },
    () => {
      toast(failed);
    },
  );
}

export function copyPrompt(prompt: string): void {
  copyText(prompt, gt("prompt.copied"), gt("prompt.copyFailed"));
}

export function AgentPrompt({
  prompt,
  look = "full",
  label,
  headingLevel = 3,
  className,
}: AgentPromptProps) {
  const labelId = useId();
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const copy = (
    <Button
      variant="secondary"
      onClick={() => {
        copyPrompt(prompt);
      }}
    >
      {gt("prompt.copy")}
    </Button>
  );
  if (look === "compact")
    return (
      <div className={cn("ce-prompt ce-prompt--compact", className)}>
        <span id={labelId} className="ui-small ce-prompt__or">
          {label ?? gt("prompt.or")}
        </span>
        <code className="ui-small ce-prompt__text">{prompt}</code>
        <span className="ui-small ce-prompt__limits">{gt("prompt.limitsShort")}</span>
        {copy}
      </div>
    );
  return (
    <section className={cn("ce-prompt", className)} aria-labelledby={labelId}>
      <Heading id={labelId} className="ui-heading">
        {gt("prompt.heading")}
      </Heading>
      <code className="ui-small ce-prompt__text">{prompt}</code>
      <div className="ce-prompt__actions">{copy}</div>
      <p className="ui-small ce-prompt__limits">{gt("prompt.limits")}</p>
    </section>
  );
}
