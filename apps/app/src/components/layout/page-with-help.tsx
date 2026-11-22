/**
 * A page with help beside it (T-090, CR-114; boards Patterns, Responsive and
 * Review): on a desktop the help is a side column of at least 320 px that a
 * person can hide, remembered in this browser; below 1200 px it collapses to
 * one "Help" row that opens a sheet, so it never pushes the task down.
 */
import { Button, Icon, Sheet, SheetContent } from "@ce/ui";
import { useState, type ReactNode } from "react";
import { t } from "../../messages/index.ts";
import { st } from "./messages.ts";
import { useViewport } from "./viewport.ts";

export interface PageWithHelpProps {
  /** The guide panel, agent card or context for this page. */
  help: ReactNode;
  /** Names the remembered choice to hide the column, one per page. */
  id: string;
  children: ReactNode;
}

const HIDDEN = "hidden";

function storageKey(id: string): string {
  return `ce-help-${id}`;
}

function readHidden(id: string): boolean {
  try {
    return window.localStorage.getItem(storageKey(id)) === HIDDEN;
  } catch {
    return false;
  }
}

function saveHidden(id: string, hidden: boolean): void {
  try {
    if (hidden) window.localStorage.setItem(storageKey(id), HIDDEN);
    else window.localStorage.removeItem(storageKey(id));
  } catch {
    // Storage can be off (a private window); the column still toggles for this visit.
  }
}

export function PageWithHelp({ help, id, children }: PageWithHelpProps) {
  const viewport = useViewport();
  const [hidden, setHidden] = useState(() => readHidden(id));
  const [sheetOpen, setSheetOpen] = useState(false);

  if (viewport !== "desktop")
    return (
      <div className="ce-app-with-help">
        <Button
          variant="quiet"
          className="ce-app-help-row"
          aria-haspopup="dialog"
          onClick={() => {
            setSheetOpen(true);
          }}
        >
          <Icon name="information" />
          {st("help")}
        </Button>
        <div className="ce-app-with-help__main">{children}</div>
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent title={st("help")} closeLabel={t("app.close")}>
            {help}
          </SheetContent>
        </Sheet>
      </div>
    );

  const toggle = () => {
    saveHidden(id, !hidden);
    setHidden(!hidden);
  };
  return (
    <div className="ce-app-with-help" data-help={hidden ? "hidden" : "shown"}>
      <div className="ce-app-with-help__main">{children}</div>
      <aside className="ce-app-help" aria-label={st("help")}>
        <Button variant="quiet" size="sm" aria-expanded={!hidden} onClick={toggle}>
          <Icon name="information" />
          {hidden ? st("help.show") : st("help.hide")}
        </Button>
        {hidden ? null : <div className="ce-app-help__body">{help}</div>}
      </aside>
    </div>
  );
}
