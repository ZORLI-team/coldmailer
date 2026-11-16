// T-048: research.completed tells who started the run through BuildBase
// (`research_finished`, AC-F031-1, CR-058), or the workspace's admins when
// the system started it; thin research says it waits for review.
import { createEvent, getEvent } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { companies } from "@ce/db";
import { describe, expect, it } from "vitest";
import { handlers } from "../../events/handlers/index.ts";
import {
  database,
  handle,
  notificationsIn,
  sentEvents,
  teamWithMailboxes,
  useNotifications,
} from "../../features/notifications/fixtures/notifications.ts";
import { RESEARCH_HANDLERS, researchNotifier } from "./handlers.ts";

const harness = useNotifications();
const { api } = harness;

async function companyOf(workspaceId: Id<"ws">) {
  const id = newId("co");
  const db = database();
  await db.batch([
    db.forWorkspace(workspaceId).insert(companies, {
      id,
      name: "Northwind Studio",
      domain: `${crypto.randomUUID().slice(0, 8)}.northwindstudio.example`,
      employees: null,
      industry: null,
      location: null,
      status: "new",
      source: "domains",
      importId: null,
      addedBy: "test",
    }),
  ]);
  return id;
}

function completed(
  workspaceId: Id<"ws">,
  companyId: Id<"co">,
  actor: string | null,
  thin: { thin: boolean; thinReason: string | null; evidence: number },
) {
  return createEvent(getEvent("research.completed", 1), {
    workspaceId,
    subject: `company:${companyId}`,
    actor,
    correlationId: newId("cor"),
    causationId: null,
    payload: {
      companyId,
      personaId: newId("prs"),
      personaVersion: 1,
      runId: newId("cor"),
      pagesRead: 3,
      ...thin,
    },
  });
}

describe("research notifications", () => {
  it("CR-058 is registered for research.completed under notifications.research_finished", () => {
    expect(handlers.list()).toContainEqual({
      type: "research.completed",
      handler: RESEARCH_HANDLERS.finished,
    });
    expect(RESEARCH_HANDLERS.finished).toBe("notifications.research_finished");
  });

  it("AC-F031-1 tells who started the run that the research is ready, once, linking to the company", async () => {
    const { workspaceId, seeded, member } = await teamWithMailboxes(api);
    const companyId = await companyOf(workspaceId);
    const event = completed(workspaceId, companyId, member._id, {
      thin: false,
      thinReason: null,
      evidence: 3,
    });
    const notifier = researchNotifier(harness.deps);
    await handle(notifier, event);
    await handle(notifier, event, 2);
    const sent = notificationsIn(api, seeded.workspace._id);
    expect(sent.map((n) => [n.event, n.userId, n.data?.["link"]])).toEqual([
      ["research_finished", member._id, `/companies/${companyId}`],
    ]);
    expect(sent[0]?.data?.["message"]).toBe(
      "Northwind Studio is researched: 3 quotes from 3 pages, each checked against the saved page.",
    );
    expect((await sentEvents(workspaceId)).map((row) => row.payload["notification"])).toEqual([
      "research_finished",
    ]);
  });

  it("AC-F031-1 AC-F037-4 thin research started by the system tells the admins it waits for review", async () => {
    const { workspaceId, seeded } = await teamWithMailboxes(api);
    const companyId = await companyOf(workspaceId);
    await handle(
      researchNotifier(harness.deps),
      completed(workspaceId, companyId, null, { thin: true, thinReason: "blocked", evidence: 0 }),
    );
    const sent = notificationsIn(api, seeded.workspace._id);
    expect(sent.length).toBeGreaterThan(0);
    for (const notice of sent) {
      expect(notice.event).toBe("research_finished");
      expect(notice.data?.["title"]).toBe("Research needs a look");
      expect(notice.data?.["message"]).toBe(
        "Research on Northwind Studio is thin: its site refused us. It waits for your review.",
      );
    }
  });
});
