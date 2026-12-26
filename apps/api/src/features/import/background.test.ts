// CR-232: a file with more than IMPORT_ROWS_MAX rows is imported by the
// queue, a part at a time: a person joins a company an earlier part added,
// counts and skipped rows add up, a repeated event adds nothing, a part that
// meets another import starts over, and one that cannot go on says so.
import { IMPORT_ROWS_MAX, RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { parseEvent, type EventEnvelope } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { asc, companies, contacts, eq, outboxEvents } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { WORKSPACE_BLOBS } from "../../config/index.ts";
import { eventFromRow } from "../../events/dispatcher.ts";
import { runHandler } from "../../events/run-handler.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { clock } from "../mailboxes/fixtures/mailboxes-api.ts";
import { importFinisher, importPartSaver } from "./background.ts";
import {
  db,
  imported,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi,
  type ImportAnswer,
} from "./fixtures/imports.ts";

useMailboxesApi();

const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
const ROWS = IMPORT_ROWS_MAX + 2;

interface Answer extends ImportAnswer {
  status: string;
  rowsDone: number;
  skippedCount: number;
  failureCode: string | null;
}

/** ROWS rows: the first after the first part joins the first company, the last names no domain. */
function longCsv(): string {
  const lines = Array.from({ length: IMPORT_ROWS_MAX }, (_, at) => {
    const domain = `agency${String(at)}.example`;
    return `Agency ${String(at)},${domain},p@${domain}`;
  });
  return [
    "Company,Domain,Email",
    ...lines,
    "Agency 0,agency0.example,second@agency0.example",
    "Nowhere,not a domain,",
  ].join("\n");
}

const runtime = () => createEventRuntime(env, { now: () => clock.now() });
const blobs = () => Promise.resolve(env.BLOBS);
const saver = importPartSaver({ blobs, runtime: () => Promise.resolve(runtime()) });

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  const started = (await imported(as, {
    source: "csv",
    csv: longCsv(),
    fileName: "long.csv",
  })) as Answer;
  const workspace = db().forWorkspace(workspaceId);
  const events = async (type: string): Promise<EventEnvelope[]> => {
    const rows = await workspace.select(outboxEvents, {
      where: eq(outboxEvents.type, type),
      orderBy: [asc(outboxEvents.createdAt), asc(outboxEvents.id)],
    });
    return rows.map((row) => parseEvent(eventFromRow(row)));
  };
  const last = async (type: string) => {
    const event = (await events(type)).at(-1);
    if (event === undefined) throw new Error(`no ${type}`);
    return event;
  };
  const read = async () =>
    await (await send("GET", `/v1/imports/${started.id}`, as)).json<Answer>();
  const files = async () => {
    const prefix = `${WORKSPACE_BLOBS.imports}${workspaceId}/`;
    return (await env.BLOBS.list({ prefix })).objects.map(({ key }) => key);
  };
  return { workspaceId, workspace, started, events, last, read, files };
}

describe("a large import", () => {
  it("CR-232 goes on in the background, part by part, and its file goes at the end", async () => {
    const { workspace, started, last, read, files } = await setUp();
    expect(started).toMatchObject({
      status: "running",
      rows: ROWS,
      rowsDone: 0,
      companiesAdded: 0,
    });
    expect(await files()).toHaveLength(2);

    const first = await last("import.requested");
    expect(await runHandler(runtime(), first, saver, 1, logger)).toEqual({ kind: "processed" });
    expect(await read()).toMatchObject({
      status: "running",
      rowsDone: IMPORT_ROWS_MAX,
      companiesAdded: IMPORT_ROWS_MAX,
    });
    // Delivered again, it adds nothing.
    expect(await runHandler(runtime(), first, saver, 2, logger)).toEqual({ kind: "skipped" });

    await runHandler(runtime(), await last("import.continued"), saver, 1, logger);
    expect(await read()).toMatchObject({
      status: "done",
      rowsDone: ROWS,
      companiesAdded: IMPORT_ROWS_MAX,
      contactsAdded: IMPORT_ROWS_MAX + 1,
      skippedCount: 1,
      skipped: [{ row: ROWS, part: "company", reason: "invalid_domain" }],
    });
    const [joined] = await workspace.select(contacts, {
      where: eq(contacts.email, "second@agency0.example"),
    });
    const [company] = await workspace.select(companies, {
      where: eq(companies.domain, "agency0.example"),
    });
    expect(joined?.companyId).toBe(company?.id);

    await runHandler(
      runtime(),
      await last("import.completed"),
      importFinisher({ blobs }),
      1,
      logger,
    );
    expect(await files()).toEqual([]);
  });

  it("CR-232 a part that meets another import starts over, and adds what is still missing", async () => {
    const { workspaceId, workspace, last, events, read } = await setUp();
    const other = {
      id: newId("co"),
      name: "Agency 5",
      domain: "agency5.example",
      status: "new",
      source: "csv" as const,
      importId: newId("cor"),
      addedBy: "u2",
    };
    // The other import commits between this part's look at the workspace and its own commit.
    const meeting = importPartSaver({
      blobs,
      runtime: () => Promise.resolve(runtime()),
    });
    const late = {
      ...meeting,
      async handle(...[event, context]: Parameters<typeof meeting.handle>) {
        await meeting.handle(event, context);
        await db().forWorkspace(workspaceId).insert(companies, other);
      },
    };
    const outcome = await runHandler(runtime(), await last("import.requested"), late, 1, logger);
    expect(outcome).toEqual({ kind: "followed_up" });
    expect(await workspace.select(companies)).toHaveLength(1);

    const again = await last("import.continued");
    expect(again.payload).toMatchObject({ part: 0, tries: 1 });
    await runHandler(runtime(), again, saver, 1, logger);
    expect(await events("import.completed")).toEqual([]);
    expect(await read()).toMatchObject({ companiesAdded: IMPORT_ROWS_MAX - 1 });
    expect(await workspace.select(companies)).toHaveLength(IMPORT_ROWS_MAX);
  });

  it("CR-232 one that cannot go on is failed, with what it added kept", async () => {
    const { workspace, last, read } = await setUp();
    await runHandler(runtime(), await last("import.requested"), saver, 1, logger);
    const gone = importPartSaver({
      blobs: () => Promise.resolve({ get: () => Promise.resolve(null) } as unknown as R2Bucket),
      runtime: () => Promise.resolve(runtime()),
    });
    await runHandler(runtime(), await last("import.continued"), gone, 1, logger);
    const ended = await last("import.completed");
    expect(ended.payload).toMatchObject({ status: "failed", failureCode: "import.part_missing" });
    await runHandler(runtime(), ended, importFinisher({ blobs }), 1, logger);
    expect(await read()).toMatchObject({
      status: "failed",
      failureCode: "import.part_missing",
      rowsDone: IMPORT_ROWS_MAX,
    });
    expect(await workspace.select(companies)).toHaveLength(IMPORT_ROWS_MAX);
  });

  it("CR-232 one whose retries ran out is failed too", async () => {
    const { last } = await setUp();
    const busy = importPartSaver({
      blobs: () => Promise.reject(new TypeError("R2 is busy")),
      runtime: () => Promise.resolve(runtime()),
    });
    const first = await last("import.requested");
    expect(await runHandler(runtime(), first, busy, 1, logger)).toMatchObject({ kind: "retry" });
    const spent = RETRY_DELAYS_SECONDS.length + 1;
    expect(await runHandler(runtime(), first, busy, spent, logger)).toEqual({
      kind: "followed_up",
    });
    expect((await last("import.completed")).payload).toMatchObject({ status: "failed" });
  });
});
