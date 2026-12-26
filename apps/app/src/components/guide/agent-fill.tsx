/**
 * "Fill in with your agent" (CR-154): one button, the same on every screen that
 * asks a person to write something an agent can write over MCP. It opens the
 * two steps that takes: connect the agent (the MCP address, and whether
 * agent sign-in is ready), then paste the prompt made for that screen. The
 * agent saves as the person, so what it made is checked here afterwards; it
 * never sends, launches or approves.
 */
import { Button, Icon, Loading, Notice, Sheet, SheetContent, SheetTrigger, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAgentConnection } from "../../routes/home/queries.ts";
import { AGENT_PATH } from "../layout/app-nav.tsx";
import { copyText } from "../../lib/copy-text.ts";
import { gt } from "./messages.ts";
import "../../styles/screens/guide.css";

export interface AgentFillProps {
  prompt: string;
  /** The button's words, where "Fill in with your agent" does not say what comes out. */
  label?: string;
  variant?: "primary" | "secondary";
}

export function AgentFill({ prompt, label, variant = "secondary" }: AgentFillProps) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant={variant}>
          <Icon name="agentAction" />
          {label ?? gt("fill.button")}
        </Button>
      </SheetTrigger>
      <SheetContent title={gt("fill.button")} closeLabel={gt("fill.close")}>
        <div className="ce-fill">
          <p className="ui-body">{gt("fill.text")}</p>
          <ol className="ce-fill__steps">
            <li>
              <h3 className="ui-heading">{gt("fill.connect")}</h3>
              <Connect onLeave={close} />
            </li>
            <li>
              <h3 className="ui-heading">{gt("fill.paste")}</h3>
              <code className="ui-small ce-prompt__text">{prompt}</code>
              <div>
                <Button
                  variant="primary"
                  onClick={() => {
                    copyText(prompt, gt("prompt.copied"), gt("prompt.copyFailed"));
                  }}
                >
                  {gt("prompt.copy")}
                </Button>
              </div>
            </li>
            <li>
              <h3 className="ui-heading">{gt("fill.check")}</h3>
              <p className="ui-small ce-prompt__limits">{gt("fill.checkText")}</p>
            </li>
          </ol>
          <p className="ui-small ce-prompt__limits">{gt("prompt.limits")}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** The address to add to the agent, or that agent sign-in is still to set up. */
function Connect({ onLeave }: { onLeave: () => void }) {
  const connection = useAgentConnection();
  if (connection.isPending) return <Loading shape="row" label={gt("fill.checking")} />;
  const how = (
    <TextLink asChild standalone>
      <Link to={AGENT_PATH} onClick={onLeave}>
        {gt("fill.how")}
      </Link>
    </TextLink>
  );
  if (connection.isError || !connection.data.ready)
    return (
      <Notice
        tone="caution"
        title={gt(connection.isError ? "fill.unknown" : "fill.notReady")}
        actions={how}
      >
        {gt(connection.isError ? "fill.unknownText" : "fill.notReadyText")}
      </Notice>
    );
  const { endpoint } = connection.data;
  return (
    <>
      <p className="ui-small ce-prompt__limits">{gt("fill.connectText")}</p>
      <code className="ui-small ce-prompt__text">{endpoint}</code>
      <div className="ce-prompt__actions">
        <Button
          onClick={() => {
            copyText(endpoint, gt("fill.addressCopied"), gt("fill.addressCopyFailed"));
          }}
        >
          {gt("fill.copyAddress")}
        </Button>
        {how}
      </div>
    </>
  );
}
