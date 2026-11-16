// @ts-check
/**
 * Everything the dry run needs in one process: the fake BuildBase and the
 * fake Google of @ce/testing (both test users are fake Gmail accounts), the
 * stand-in for the staging API, a fake clock the harness's waits move, and
 * the fake hosted sign-in page. The network is a router over these three;
 * any other host throws, so nothing outside this process is reached.
 */
import {
  createFakeBuildBase,
  createFakeGmail,
  DEMO_ROLE_PERMISSIONS,
  FAKE_GOOGLE_CLIENT,
  FakeClock,
  GOOGLE_HOSTS,
  seedWorkspace,
} from "@ce/testing";
import { roundTripError } from "../lib/errors.mjs";
import { createStagingDouble } from "./staging-double.mjs";
import { createStagingMail, HAPPY_PATH } from "./staging-mail.mjs";
import { createStagingState } from "./staging-state.mjs";

export const DRY_RUN_HOSTS = Object.freeze({
  api: "https://coldmailer-api.dry-run.test",
  buildbase: "https://buildbase.dry-run.test",
});
export const DRY_RUN_PEOPLE = Object.freeze({
  sender: "sender@outreach.dry-run.test",
  prospect: "prospect@prospect.dry-run.test",
  stranger: "someone-else@prospect.dry-run.test",
});
/** What the person's refresh token is issued for: read and send, no more. */
const PROSPECT_SCOPES = Object.freeze([
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
]);

/**
 * @param {Partial<import("./staging-mail.mjs").Scenario>} [changes] How this run's staging differs from the happy path.
 */
export function createDryRunWorld(changes = {}) {
  const scenario = { ...HAPPY_PATH, ...changes };
  const { sender, prospect, stranger } = DRY_RUN_PEOPLE;
  const clock = new FakeClock();
  const buildbase = createFakeBuildBase({ clock, baseUrl: DRY_RUN_HOSTS.buildbase });
  const { workspace } = seedWorkspace(buildbase, {
    name: "Round trip workspace",
    owner: { email: sender, name: "Sam Sender" },
    permissions: DEMO_ROLE_PERMISSIONS,
  });
  const gmail = createFakeGmail({ clock });
  for (const address of [sender, prospect, stranger]) gmail.addAccount({ address });
  const tokens = gmail.grant(scenario.prospectIsTestUser ? prospect : stranger, {
    scopes: PROSPECT_SCOPES,
  });

  const state = createStagingState({ sender, now: () => clock.now() });
  const mail = createStagingMail({ clock, gmail, state, scenario, apiUrl: DRY_RUN_HOSTS.api });
  const staging = createStagingDouble({
    apiUrl: DRY_RUN_HOSTS.api,
    buildbase,
    workspaceId: workspace._id,
    clock,
    state,
    mail,
    scenario,
  });

  /** @type {import("../lib/api.mjs").Fetch} */
  const fetch = (url, init) => {
    const target = new URL(url);
    if (target.origin === DRY_RUN_HOSTS.api) return staging.fetch(url, init);
    if (target.origin === DRY_RUN_HOSTS.buildbase) return buildbase.fetch(url, init);
    if (GOOGLE_HOSTS.includes(target.hostname)) return gmail.fetch(url, init);
    return Promise.reject(
      roundTripError("googleRefused", `the dry run reaches no outside host (${target.hostname})`),
    );
  };

  /** @type {import("../lib/sign-in.mjs").SignInPage} */
  const signInPage = async ({ url }) => {
    const page = new URL(url);
    page.searchParams.set("user", sender);
    const response = await buildbase.fetch(page.toString(), { redirect: "manual" });
    const code = new URL(response.headers.get("location") ?? "about:blank").searchParams.get(
      "code",
    );
    if (code === null)
      throw roundTripError("signInFailed", "the fake hosted page returned no code");
    return code;
  };

  return {
    /** The person's shell, with fake values only. */
    env: {
      E2E_API_URL: DRY_RUN_HOSTS.api,
      TEST_SENDER_EMAIL: sender,
      TEST_PROSPECT_EMAIL: prospect,
      TEST_PROSPECT_GOOGLE_CLIENT_ID: FAKE_GOOGLE_CLIENT.clientId,
      TEST_PROSPECT_GOOGLE_CLIENT_SECRET: FAKE_GOOGLE_CLIENT.clientSecret,
      TEST_PROSPECT_GOOGLE_REFRESH_TOKEN: tokens.refreshToken,
    },
    fetch,
    /** @type {import("../lib/wait.mjs").Clock} */
    clock: {
      now: () => clock.now(),
      sleep: (ms) => {
        clock.advance(ms);
        return Promise.resolve();
      },
    },
    signInPage,
    staging,
    gmail,
    state,
    buildbase,
  };
}
