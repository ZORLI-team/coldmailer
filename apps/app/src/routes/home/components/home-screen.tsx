/**
 * Home (`/`, T-092, CR-114; boards Main, MobileHome and Patterns): what the
 * workspace needs before it can send, worked out from the server; the next
 * step, with its button here and the prompt for an agent; the agent card
 * with the MCP address and the prompt for the whole set-up; and the guides.
 * On a desktop the agent card and guides are the help column; below 1200 px
 * one Help row opens them. Each thing shows once (CR-123, UI-18): the agent
 * lives in the help column, the next step's button on its card, and Pause
 * all sending in the navigation. A member who does not set the workspace up
 * sees only their own step, connecting their mailbox, and where they will
 * work (CR-123, UI-4).
 */
import { Skeleton } from "@ce/ui";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { PageWithHelp } from "../../../components/layout/page-with-help.tsx";
import { useHomeReads, useSetsUp } from "../queries.ts";
import { AgentCard } from "./agent-card.tsx";
import { Checklist } from "./checklist.tsx";
import { GuidesList, HomeGuide } from "./guides.tsx";
import { ht } from "./messages.ts";
import { needsAttention } from "./attention.ts";
import { NeedsYou } from "./needs-you.tsx";
import { NextStep } from "./next-step.tsx";
import { allAnswered, homeSteps, nextStep, STEP_COUNT, type HomeStep } from "./steps.ts";
import "./home.css";

function Help({ prompt }: { prompt: string | null }) {
  return (
    <>
      <AgentCard prompt={prompt} />
      <HomeGuide />
      <GuidesList />
    </>
  );
}

/**
 * The header follows the progress (CR-118): seven steps to start, how many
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
  return {
    title,
    text: ht(left === 1 ? "text.left.one" : "text.left.many", { left, count: steps.length }),
  };
}

/** A member's own steps: their mailbox; the rest is the admins' (CR-123, UI-4). */
const MEMBER_STEPS: ReadonlySet<string> = new Set(["mailbox"]);

export function HomeScreen() {
  const reads = useHomeReads();
  const setsUp = useSetsUp();
  const answered = allAnswered(reads) && setsUp !== null;
  const all = answered ? homeSteps(reads) : [];
  const steps = setsUp === false ? all.filter((step) => MEMBER_STEPS.has(step.id)) : all;
  const next = answered ? nextStep(steps) : null;
  const attention = answered ? needsAttention(reads) : [];
  const ready = answered && next === null && attention.length === 0;
  const { title, text } =
    setsUp === false
      ? { title: ht(ready ? "member.title.ready" : "member.title"), text: ht("member.text") }
      : answered && next === null && attention.length > 0
        ? { title: ht("title.held"), text: ht("text.held") }
        : headline(steps, ready);
  return (
    <div className="ce-app-page ce-home">
      <PageHeader title={title} text={text} />
      <PageWithHelp
        id="home"
        help={<Help prompt={ready || setsUp === false ? null : ht("prompt.all")} />}
      >
        {answered ? (
          <>
            <NeedsYou items={attention} />
            <NextStep step={next} total={steps.length} />
            <Checklist steps={steps} next={next} />
          </>
        ) : (
          <Skeleton className="ce-app-skeleton--row" aria-label={ht("loading")} />
        )}
      </PageWithHelp>
    </div>
  );
}
