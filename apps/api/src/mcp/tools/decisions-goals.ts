/**
 * Agent decisions (CR-122) for goals and wins (CR-255): `manage_goals`
 * lists, makes, changes, archives and restores what outreach can be for, so
 * an agent can set the product up for a use nobody planned;
 * `manage_wins` lists what came of it, records a win or that one is waited
 * for, and takes it back. None sends email, and each can be undone.
 */
import { APP_ROUTES } from "@ce/core/app-routes";
import { screenOf } from "./links.ts";
import { action, read, write, type AgentDecision } from "./decision-kinds.ts";

const GOALS = {
  name: "manage_goals",
  title:
    "List, make and change the goals offers can have: what we want, which wins count, how to check them and what to keep about each company or person",
};
const goal = (name: string) => write(APP_ROUTES.goals, { group: action(GOALS, name) });

const WINS = {
  name: "manage_wins",
  title:
    "List what came of outreach, record that a person or company did what a goal wants, ask to look for it later, or take it back",
};
const win = (name: string) => write(screenOf(APP_ROUTES.company), { group: action(WINS, name) });

export const GOAL_DECISIONS: Readonly<Record<string, AgentDecision>> = Object.freeze({
  listGoals: read({ group: action(GOALS, "list") }),
  saveGoal: goal("save"),
  archiveGoal: goal("archive"),
  restoreGoal: goal("restore"),
  listWins: read({ group: action(WINS, "list") }),
  recordWin: win("record"),
  undoWin: win("undo"),
});
