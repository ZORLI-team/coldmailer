/**
 * Signed in with no workspace yet (CR-126): how to make the first one. The
 * workspace menu is BuildBase's own (D-002), so this opens that
 * menu from here (CR-150) and says where it is, instead of drawing another; the new workspace reaches the API by
 * BuildBase's webhook and Home's steps follow.
 */
import { WorkspaceSwitcher as BuildBaseWorkspaceSwitcher } from "@buildbase/sdk/react";
import { buttonVariants } from "@ce/ui";
import { ht } from "./messages.ts";

export function FirstWorkspace() {
  return (
    <section className="ce-home-panel ce-home-first" aria-labelledby="home-first">
      <h2 id="home-first" className="ui-heading">
        {ht("noWorkspace.how")}
      </h2>
      <ol>
        <li className="ui-body">{ht("noWorkspace.step1")}</li>
        <li className="ui-body">{ht("noWorkspace.step2")}</li>
        <li className="ui-body">{ht("noWorkspace.step3")}</li>
      </ol>
      <BuildBaseWorkspaceSwitcher
        trigger={() => (
          <span className={buttonVariants({ variant: "primary" })}>{ht("noWorkspace.open")}</span>
        )}
      />
    </section>
  );
}
