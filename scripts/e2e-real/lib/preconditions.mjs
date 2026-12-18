// @ts-check
/**
 * What must be true before anything is sent (T-073 step 2): staging is set
 * up, the test person is signed in, the sender mailbox is connected and may
 * send, test mode is on for it, the workspace has its compliance footer
 * (an enrolment outside a campaign is refused without one), triage and
 * drafting have a model that can run, and the prospect's Gmail is the test
 * account named. A failure here
 * stops the run before the first email.
 */
import { maskEmail } from "@ce/core/masking";
import { chooseWorkspace } from "./api.mjs";
import { signIn } from "./sign-in.mjs";

/**
 * @typedef {object} Context
 * @property {import("./config.mjs").RoundTripConfig} config
 * @property {import("./api.mjs").ApiSession} api
 * @property {import("./gmail.mjs").ProspectGmail} gmail
 * @property {import("./api.mjs").Fetch} fetch
 * @property {import("./wait.mjs").Clock} clock
 * @property {import("./report.mjs").Report} report
 * @property {import("./sign-in.mjs").SignInPage} signInPage
 * @property {boolean} enableTestMode
 * @property {string} runId
 */

/** @param {unknown} error */
export function problemOf(error) {
  if (error instanceof Error) {
    const coded = /** @type {{ code?: unknown, status?: unknown }} */ (error);
    const code = typeof coded.code === "string" ? `${coded.code}` : error.name;
    const status = typeof coded.status === "number" && coded.status > 0 ? ` ${coded.status}` : "";
    return `${code}${status}: ${error.message}`;
  }
  return String(error);
}

/**
 * Runs one check; a thrown error fails it with the error's code.
 * @param {Context} ctx
 * @param {{ id: string, label: string }} check
 * @param {() => Promise<{ ok: boolean, detail: string }>} run
 */
async function checked(ctx, check, run) {
  try {
    const { ok, detail } = await run();
    ctx.report[ok ? "pass" : "fail"]({ ...check, stage: "precondition", detail });
    return ok;
  } catch (error) {
    ctx.report.fail({ ...check, stage: "precondition", detail: problemOf(error) });
    return false;
  }
}

/** @typedef {{ id: string, address: string }} SenderMailbox */

/**
 * @param {Context} ctx
 * @returns {Promise<SenderMailbox | null>} The sender mailbox when every precondition holds.
 */
export async function checkPreconditions(ctx) {
  const { api, config } = ctx;
  const { client } = api;
  /** @type {SenderMailbox | null} */
  let mailbox = null;

  const steps = [
    () =>
      checked(
        ctx,
        { id: "precondition.api", label: "The API answers and setup is complete" },
        async () => {
          const health = await client.call("getHealth");
          const ok = health.setup?.status === "complete" && health.vault?.status === "ok";
          return {
            ok,
            detail: `setup ${health.setup?.status ?? "unknown"}, vault ${health.vault?.status ?? "unknown"}`,
          };
        },
      ),
    () =>
      checked(
        ctx,
        { id: "precondition.session", label: "The test person is signed in" },
        async () => {
          const { via, buildbase } = await signIn({
            api,
            fetch: ctx.fetch,
            sessionId: config.sessionId,
            port: config.signInPort,
            page: ctx.signInPage,
          });
          const { session } = await client.call("readSession");
          const workspace = await chooseWorkspace({
            fetch: ctx.fetch,
            serverUrl: buildbase.serverUrl,
            sessionId: session.sessionId,
            wanted: config.workspaceId,
          });
          api.useWorkspace(workspace.id);
          ctx.report.note("workspace", workspace.id);
          return {
            ok: true,
            detail: `${maskEmail(session.user.email)} by ${via}, workspace ${workspace.name}`,
          };
        },
      ),
    () =>
      checked(
        ctx,
        { id: "precondition.mailbox", label: "The sender mailbox is connected on staging" },
        async () => {
          const { items } = await client.call("listMailboxes");
          const found = items.find((item) => item.address.toLowerCase() === config.senderEmail);
          if (found === undefined)
            return { ok: false, detail: "no mailbox with TEST_SENDER_EMAIL is visible" };
          mailbox = { id: found.id, address: found.address };
          ctx.report.note("mailbox", found.id);
          const ok = found.provider === "google" && found.status === "connected";
          return { ok, detail: `${found.provider}, ${found.status}` };
        },
      ),
    () =>
      checked(
        ctx,
        { id: "precondition.mailbox_health", label: "The sender mailbox may send" },
        async () => {
          const { items } = await client.call("getMailboxHealth");
          const health = items.find((item) => item.id === mailbox?.id);
          if (health === undefined) return { ok: false, detail: "no health for the mailbox" };
          const room = health.sending.slotsToday < health.sending.dailyCap;
          return {
            ok: !health.sending.paused && room,
            detail: `${health.sending.paused ? "paused" : "not paused"}, ${health.sending.slotsToday} of ${health.sending.dailyCap} sends used today`,
          };
        },
      ),
    () =>
      checked(
        ctx,
        { id: "precondition.test_mode", label: "Test mode is on for the sender mailbox" },
        () => testMode(ctx, mailbox),
      ),
    () =>
      checked(
        ctx,
        { id: "precondition.footer", label: "The workspace has its compliance footer" },
        async () => {
          const { setting } = await client.call("getSetting", {
            path: { section: "compliance_footer" },
          });
          const line = (/** @type {string} */ key) =>
            typeof setting.value[key] === "string" && String(setting.value[key]).trim() !== "";
          const ok = line("postalAddress") && line("optOutLine");
          return {
            ok,
            detail: ok
              ? "postal address and opt-out line saved"
              : "save the postal address and opt-out line in Settings first",
          };
        },
      ),
    () =>
      checked(
        ctx,
        { id: "precondition.models", label: "Triage and drafting have a model that can run" },
        async () => {
          const overview = await client.call("getModels");
          const problems = [];
          for (const task of /** @type {const} */ (["triage", "drafting"])) {
            const uses = overview.tasks.find((entry) => entry.task === task)?.uses ?? null;
            if (uses === null) problems.push(`${task} has no model`);
            else if (
              uses.provider === "workers-ai" &&
              !overview.transport.binding &&
              !overview.transport.gateway
            )
              problems.push(
                `${task} uses Workers AI, but the Worker has no AI binding or AI Gateway`,
              );
          }
          const names = overview.tasks
            .filter((entry) => entry.task === "triage" || entry.task === "drafting")
            .map(
              (entry) =>
                `${entry.task}: ${entry.uses ? `${entry.uses.provider}/${entry.uses.model}` : "none"}`,
            );
          return {
            ok: problems.length === 0,
            detail: problems.length > 0 ? problems.join("; ") : names.join(", "),
          };
        },
      ),
    () =>
      checked(
        ctx,
        { id: "precondition.prospect", label: "The prospect's Gmail is TEST_PROSPECT_EMAIL" },
        async () => {
          const address = await ctx.gmail.address();
          const ok = address === config.prospectEmail && address !== config.senderEmail;
          return {
            ok,
            detail: ok ? maskEmail(address) : "the refresh token belongs to another account",
          };
        },
      ),
  ];
  for (const step of steps) if (!(await step())) return null;
  return mailbox;
}

/**
 * Test mode lets the sender's steps skip the send window (T-039). Read with
 * `instance_settings.read`; turned on only when `--enable-test-mode` asks.
 * @param {Context} ctx
 * @param {SenderMailbox | null} mailbox
 */
async function testMode(ctx, mailbox) {
  if (mailbox === null) return { ok: false, detail: "no sender mailbox" };
  const { client } = ctx.api;
  const { setting } = await client.call("getInstanceSetting", { path: { section: "test_mode" } });
  const value = /** @type {{ enabled?: unknown, mailboxIds?: unknown }} */ (setting.value);
  const listed = Array.isArray(value.mailboxIds)
    ? value.mailboxIds.filter((id) => typeof id === "string")
    : [];
  if (value.enabled === true && listed.includes(mailbox.id)) return { ok: true, detail: "on" };
  if (!ctx.enableTestMode)
    return {
      ok: false,
      detail:
        "off for this mailbox; an instance admin turns it on (or run with --enable-test-mode)",
    };
  await client.call("updateInstanceSetting", {
    path: { section: "test_mode" },
    body: {
      value: { enabled: true, mailboxIds: [...new Set([...listed, mailbox.id])] },
      version: setting.version,
    },
  });
  return { ok: true, detail: "turned on by --enable-test-mode" };
}
