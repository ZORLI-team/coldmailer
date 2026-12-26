/**
 * Home (`/`, T-092, CR-114, CR-126; boards Main, MobileHome and Patterns):
 * the single place that says what is next. What the workspace needs before
 * it can send, worked out from the server; the next step, with why, how
 * long and what to have ready, its button here and the prompt for an
 * agent; the agent card with the MCP address and the prompt for the whole
 * set-up; and the guides. On a desktop the agent card and guides are the
 * help column; below 1200 px one Help row opens them. Each thing shows once
 * (CR-123, UI-18). A member who does not set the workspace up sees only
 * their own step, connecting their mailbox when their role may, and where
 * they will work (CR-123, UI-4). Signed in with no workspace yet, Home says
 * how to make the first one (CR-126). Once a campaign has launched, what waits
 * for a person and what went out come before the steps left (CR-150), and how
 * many people and companies are at each stage (CR-204).
 */
import { Loading } from "@ce/ui";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { PageWithHelp } from "../../../components/layout/page-with-help.tsx";
import { useConnectsMailboxes, useHomeReads, useSetsUp } from "../queries.ts";
import { useNoWorkspace, useWorkspacesFailed } from "../../../lib/workspace-chosen.ts";
import { AgentCard } from "./agent-card.tsx";
import { needsAttention } from "./attention.ts";
import { Checklist } from "./checklist.tsx";
import { Everyone } from "./everyone.tsx";
import { FirstWorkspace } from "./first-workspace.tsx";
import { GuidesList, HomeGuide } from "./guides.tsx";
import { ht } from "./messages.ts";
import { NeedsYou } from "./needs-you.tsx";
import { Today } from "./today.tsx";
import { NextStep } from "./next-step.tsx";
import { startsFromWebsite, WebsiteStart } from "./website-start.tsx";
import { allAnswered, homeSteps, nextStep, STEP_COUNT, type HomeStep } from "./steps.ts";
import "../../../styles/screens/home.css";

/** The help column; the agent card needs a workspace to sign in to. */
function Help({ prompt, agent }: { prompt: string | null; agent: boolean }) {
  return (
    <>
      {agent ? <AgentCard prompt={prompt} /> : null}
      <HomeGuide />
      <GuidesList />
    </>
  );
}

/**
 * The header follows the progress (CR-118): every step to start, how many
 * are left once some are done, and "Finish setting up" once a campaign has
 * launched with a step still open.
 */
function headline(steps: readonly HomeStep[], ready: boolean): { title: string; text: string } {
  if (ready) return { title: ht("title.ready"), text: ht("text.ready") };
  const left = steps.filter((step) => step.status !== "done").length;
  const launched = steps.some((step) => step.id === "campaign" && step.status === "done");
  const title = ht(launched ? "title.finish" : "title");
  if (steps.length === 0 || left === steps.length)
    return { title, text: ht("text", { count: STEP_COUNT }) };
  if (launched)
    return {
      title,
      text: ht(left === 1 ? "text.finish.one" : "text.finish.many", { left, count: steps.length }),
    };
  return {
    title,
    text: ht(left === 1 ? "text.left.one" : "text.left.many", { left, count: steps.length }),
  };
}

/** A member's own steps: their mailbox, when their role may connect one (CR-123, UI-4). */
const MEMBER_STEPS: ReadonlySet<string> = new Set(["mailbox"]);

function memberHeadline(ready: boolean, connects: boolean): { title: string; text: string } {
  if (!connects) return { title: ht("member.title.ready"), text: ht("member.text.review") };
  return { title: ht(ready ? "member.title.ready" : "member.title"), text: ht("member.text") };
}

export function HomeScreen() {
  const reads = useHomeReads();
  const setsUp = useSetsUp();
  const connects = useConnectsMailboxes();
  const noWorkspace = useNoWorkspace();
  // The shell says why, above (WorkspaceNotice): Home waits for no answer that never comes.
  const unread = useWorkspacesFailed();
  const answered = allAnswered(reads) && setsUp !== null;
  const all = answered ? homeSteps(reads) : [];
  const steps =
    setsUp === false ? all.filter((step) => connects && MEMBER_STEPS.has(step.id)) : all;
  const next = answered ? nextStep(steps) : null;
  const attention = answered ? needsAttention(reads) : [];
  const ready = answered && next === null && attention.length === 0;
  const launched = all.some((step) => step.id === "campaign" && step.status === "done");
  const website = setsUp === true && startsFromWebsite(steps);
  const { title, text } = noWorkspace
    ? { title: ht("noWorkspace.title"), text: ht("noWorkspace.text") }
    : setsUp === false
      ? memberHeadline(ready, connects)
      : answered && next === null && attention.length > 0
        ? { title: ht("title.held"), text: ht("text.held") }
        : headline(steps, ready);
  let body;
  if (noWorkspace) body = <FirstWorkspace />;
  else if (unread) body = null;
  else if (!answered) body = <Loading shape="row" label={ht("loading")} />;
  else
    body = (
      <>
        <NeedsYou items={attention} />
        <Today launched={launched} />
        <Everyone />
        {website ? <WebsiteStart /> : null}
        <NextStep step={next} total={steps.length} launched={setsUp && launched} second={website} />
        {steps.length === 0 ? null : <Checklist steps={steps} next={next} />}
      </>
    );
  return (
    <div className="ce-app-page ce-home">
      <PageHeader title={title} text={text} />
      <PageWithHelp
        id="home"
        help={
          <Help prompt={ready || setsUp === false ? null : ht("prompt.all")} agent={!noWorkspace} />
        }
      >
        {body}
      </PageWithHelp>
    </div>
  );
}
