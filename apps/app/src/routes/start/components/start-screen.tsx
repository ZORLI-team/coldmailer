/**
 * The website start (`/start`, CR-151): the product page's address, then the
 * offer, persona and sequence drafted from it, checked and saved together,
 * then straight on to the next setup step. Nothing is saved before the
 * person saves it, and nothing is sent.
 */
import { toast } from "@ce/ui";
import { Link, useNavigate } from "@tanstack/react-router";
import { AgentFill } from "../../../components/guide/agent-fill.tsx";
import { gt } from "../../../components/guide/messages.ts";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { setupPathMode } from "../../../lib/setup-path-mode.ts";
import { homeSteps, type HomeStep } from "../../home/components/steps.ts";
import { useHomeReads } from "../../home/queries.ts";
import { useSequenceTemplates } from "../../sequences/components/template-picker/queries.ts";
import { AddressForm } from "./address-form.tsx";
import { Drafts } from "./drafts.tsx";
import { sw } from "./messages.ts";
import { useWebsiteStart, type Checked } from "./use-website-start.ts";
import "../../../styles/screens/start.css";

const DRAFTED: ReadonlySet<string> = new Set(["offer", "persona", "sequence"]);

/** The first step this screen does not do itself. */
function afterThis(steps: readonly HomeStep[]): HomeStep | null {
  return steps.find((step) => !DRAFTED.has(step.id) && step.status === "todo") ?? null;
}

export function StartScreen() {
  const start = useWebsiteStart();
  const next = afterThis(homeSteps(useHomeReads()));
  const library = useSequenceTemplates(null);
  const navigate = useNavigate();
  const save = async (checked: Checked) => {
    if (!(await start.save(checked))) return;
    toast(sw("saved"));
    if (next === null) {
      await navigate({ to: "/" });
      return;
    }
    setupPathMode.start();
    const { link } = next.action;
    await ("id" in link
      ? navigate({ to: link.to, params: { id: link.id } })
      : navigate({ to: link.to }));
  };
  return (
    <div className="ce-app-page ce-start">
      <PageHeader
        back={<Link to="/">{sw("back")}</Link>}
        title={sw("title")}
        text={sw("text")}
        actions={<AgentFill prompt={gt("for.start")} />}
      />
      <AddressForm reading={start.readingOffer} again={start.offer !== null} onRead={start.read} />
      <p className="ui-body ce-start__muted" role="status">
        {start.readingOffer
          ? sw("progress.offer")
          : start.readingPersona
            ? sw("progress.persona")
            : ""}
      </p>
      <ApiProblem area="offers" error={start.errors.read} />
      {start.offer === null ? null : (
        <Drafts
          page={start.page ?? ""}
          offer={start.offer}
          persona={start.persona}
          readingPersona={start.readingPersona}
          personaError={start.errors.persona}
          onRetryPersona={start.askPersona}
          templates={library.data?.items ?? []}
          readingTemplates={library.isPending}
          templatesError={library.error}
          saveLabel={next === null ? sw("saveHome") : sw("save", { title: next.title })}
          saving={start.saving}
          onSave={(checked) => void save(checked)}
        />
      )}
      <ApiProblem area="offers" error={start.errors.offer} />
      <ApiProblem area="personas" error={start.errors.savePersona} />
      <ApiProblem area="sequences" error={start.errors.sequence} />
    </div>
  );
}
