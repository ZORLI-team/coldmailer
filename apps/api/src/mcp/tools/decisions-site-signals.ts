/**
 * Agent decisions (CR-122) for the site signals a workspace defines
 * (CR-180): one grouped tool, `manage_site_signals`, lists, tries, creates,
 * changes and removes them, and checks stored pages, by `action`, as a
 * person does on a persona. None sends email or asks a website. A removed
 * signal cannot be brought back, so the tool is marked destructive.
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import { action, read, write, type AgentDecision } from "./decision-kinds.ts";

const SCREEN = APP_ROUTES.personas;
const SIGNALS = {
  name: "manage_site_signals",
  title:
    "List, try, define, change and remove the site signals the workspace looks for on companies' own pages",
};
const writes = (name: string) => write(SCREEN, { group: action(SIGNALS, name) });

export const SITE_SIGNAL_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  listSiteSignals: read({ group: action(SIGNALS, "list") }),
  trySiteSignal: read({ group: action(SIGNALS, "try") }),
  createSiteSignal: writes("create"),
  updateSiteSignal: writes("update"),
  archiveSiteSignal: write(SCREEN, { group: action(SIGNALS, "archive"), destructive: true }),
  checkSiteSignal: writes("check"),
});
