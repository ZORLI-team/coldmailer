/**
 * Step 4, the first admin (T-091), as setup always did it: the first person
 * to sign in from the browser that entered the setup code becomes the
 * instance admin and the code stops working (AC-F009-3); they come back to
 * this page. Someone already signed in without the code becomes admin by
 * entering it here. Rendered only once BuildBase is set up: sign-in is
 * BuildBase's. A browser that has not entered the code on this page (another
 * browser, or this one after a reload) is told to sign in and then enter the
 * code on the claim form, not that it holds the code (CR-117).
 */
import { useSaaSAuth } from "@buildbase/sdk/react";
import { Button, Icon } from "@ce/ui";
import { SETUP_PATH } from "../../../../config/public-paths.ts";
import { pendingRedirect } from "../../../../lib/pending-redirect.ts";
import { CodeForm, type AccessKind, type CodeFormProps } from "./code-step.tsx";
import { Check, StepBody, StuckPanel } from "./frame.tsx";
import { wt } from "./messages.ts";

/** Where the person on this page stands, from `POST /v1/setup/verify` without a code. */
export type AdminState = "checking" | "signed_out" | "claim" | "admin";

export interface AdminStepProps {
  state: AdminState;
  kind: AccessKind | undefined;
  onAccepted: CodeFormProps["onAccepted"];
  /** This page entered the setup code, so the sign-in that follows claims admin by itself. */
  codeEntered: boolean;
}

function SignIn() {
  const { signIn, isRedirecting, isLoading } = useSaaSAuth();
  return (
    <div className="ce-app-form__actions">
      <Button
        variant="primary"
        disabled={isRedirecting || isLoading}
        onClick={() => {
          pendingRedirect.save(SETUP_PATH);
          void signIn();
        }}
      >
        <Icon name="personas" />
        {wt("admin.action")}
      </Button>
    </div>
  );
}

export function AdminStep({ state, kind, onAccepted, codeEntered }: AdminStepProps) {
  const claim = state === "claim";
  let body = null;
  if (state === "admin")
    body = (
      <div className="ce-wizard__section">
        <Check>{wt("admin.done")}</Check>
        <p className="ui-body ce-wizard__muted">{wt("admin.doneText")}</p>
      </div>
    );
  else if (claim) body = <CodeForm kind={kind} onAccepted={onAccepted} />;
  else if (state === "signed_out") body = <SignIn />;
  return (
    <StepBody
      title={wt(claim ? "code.claimTitle" : "admin.title")}
      text={wt(claim ? "code.claimText" : codeEntered ? "admin.text" : "admin.textWithoutCode")}
      help={
        <StuckPanel
          items={[
            { title: wt("admin.help.other.title"), body: <p>{wt("admin.help.other.text")}</p> },
            {
              title: wt("admin.help.someone.title"),
              body: <p>{wt("admin.help.someone.text")}</p>,
            },
          ]}
        />
      }
    >
      {body}
    </StepBody>
  );
}
