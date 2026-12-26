// T-059: machine-versus-person labels end to end. A follow-up is sent with
// tracking on; its tracking URLs are requested on the tracking host as
// different clients would; the recorded events are delivered to the
// classification handlers; a reply is stored and triaged. Fake hosts, a
// fake clock and fake networks only.
import { TRACKING_CLICK_BURST_SECONDS } from "@ce/core/constants";
import { TRACKING_SIGNALS, triggersAutomations } from "@ce/core/tracking-signals";
import { MS_PER_SECOND } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { AGENTS } from "./fixtures/requests.ts";
import {
  classifiedOf,
  classifyAll,
  clock,
  deliveredText,
  followUp,
  hit,
  labelsOf,
  masterKey,
  messageRow,
  sendContext,
  sentId,
  storedReply,
  threaded,
  tokensIn,
  trackedWorkspace,
  triaged,
  useTracking,
} from "./fixtures/classify.ts";
import { openToken } from "../token.ts";

useTracking();

const MINUTE = 60 * MS_PER_SECOND;

async function sentFollowUp() {
  const setUp = await trackedWorkspace({ clicks: true, opens: true });
  const messageId = await sentId(sendContext(), followUp(setUp.mailbox));
  const host = setUp.host.hostname;
  const clicks = tokensIn(await deliveredText(setUp.mailbox), host, "/c/").map(
    (token) => `/c/${token}`,
  );
  const open = `/o/${await openToken(masterKey, setUp.workspaceId, messageId)}`;
  const message = await messageRow(setUp.workspaceId, messageId);
  return { ...setUp, host, messageId, clicks, open, message };
}

describe("machine versus person classification", () => {
  it("AC-F047-1 opens and clicks are labelled from the signals file, timing and request, with the version used", async () => {
    const { workspaceId, host, messageId, clicks, open } = await sentFollowUp();
    const [first = "", second = ""] = clicks;
    clock.advance(2 * MS_PER_SECOND);
    await hit(host, open, { userAgent: AGENTS.applePrivacy });
    clock.advance(2 * MS_PER_SECOND);
    await hit(host, first, { userAgent: AGENTS.chrome });
    await hit(host, first, { userAgent: AGENTS.chrome, method: "HEAD" });
    clock.advance(20 * MINUTE);
    await hit(host, second, { userAgent: AGENTS.pythonRequests });
    clock.advance(20 * MINUTE);
    await hit(host, open, { userAgent: AGENTS.googleProxy });
    clock.advance(MINUTE);
    await hit(host, second, { userAgent: AGENTS.safari });
    clock.advance(TRACKING_CLICK_BURST_SECONDS * MS_PER_SECOND);
    await classifyAll(workspaceId);

    expect(await labelsOf(workspaceId)).toEqual([
      { kind: "open", linkPosition: null, label: "machine", reason: "relay_at_delivery" },
      { kind: "click", linkPosition: 1, label: "machine", reason: "click_before_open" },
      { kind: "click", linkPosition: 1, label: "machine", reason: "head_request" },
      { kind: "click", linkPosition: 2, label: "machine", reason: "scanner_user_agent" },
      { kind: "open", linkPosition: null, label: "likely_person", reason: "image_proxy" },
      { kind: "click", linkPosition: 2, label: "person", reason: "browser" },
    ]);
    const classified = await classifiedOf(workspaceId);
    expect(classified).toHaveLength(6);
    expect(classified[5]).toMatchObject({
      messageId,
      kind: "click",
      label: "person",
      reason: "browser",
      previous: null,
      signalsVersion: TRACKING_SIGNALS.version,
    });
    // Ids and labels only: never a user agent or an address.
    expect(JSON.stringify(classified)).not.toContain("Mozilla");
    expect(JSON.stringify(classified)).not.toContain("198.51.100");
  });

  it("AC-F047-1 CR-139 several links clicked within a second or two are all a machine, and never a person first", async () => {
    const { workspaceId, host, clicks } = await sentFollowUp();
    const [first = "", second = ""] = clicks;
    clock.advance(30 * MINUTE);
    await hit(host, first, { userAgent: AGENTS.chrome });
    await classifyAll(workspaceId);
    // Inside its burst window the click waits, unlabelled.
    expect((await labelsOf(workspaceId))[0]).toMatchObject({ label: null });
    clock.advance(MS_PER_SECOND);
    await hit(host, second, { userAgent: AGENTS.chrome });
    await classifyAll(workspaceId);
    expect(await labelsOf(workspaceId)).toEqual([
      { kind: "click", linkPosition: 1, label: "machine", reason: "click_burst" },
      { kind: "click", linkPosition: 2, label: "machine", reason: "click_burst" },
    ]);
    expect((await classifiedOf(workspaceId)).map((each) => [each.label, each.previous])).toEqual([
      ["machine", null],
      ["machine", null],
    ]);
    // Classifying again changes nothing.
    clock.advance(TRACKING_CLICK_BURST_SECONDS * MS_PER_SECOND);
    await classifyAll(workspaceId);
    expect(await classifiedOf(workspaceId)).toHaveLength(2);
  });

  it("CR-139 a lone click is a person once its burst window has passed", async () => {
    const { workspaceId, host, clicks } = await sentFollowUp();
    clock.advance(30 * MINUTE);
    await hit(host, clicks[0] ?? "", { userAgent: AGENTS.chrome });
    await classifyAll(workspaceId);
    expect(await classifiedOf(workspaceId)).toEqual([]);
    clock.advance(TRACKING_CLICK_BURST_SECONDS * MS_PER_SECOND);
    await classifyAll(workspaceId);
    expect(await labelsOf(workspaceId)).toEqual([
      { kind: "click", linkPosition: 1, label: "person", reason: "browser" },
    ]);
  });

  it("AC-F047-2 only events labelled A person can trigger automations", async () => {
    const { workspaceId, host, clicks, open } = await sentFollowUp();
    clock.advance(45 * MINUTE);
    await hit(host, open, { userAgent: AGENTS.outlook });
    await hit(host, clicks[0] ?? "", { userAgent: AGENTS.headless });
    clock.advance(MINUTE);
    await hit(host, clicks[1] ?? "", { userAgent: AGENTS.firefox });
    clock.advance(TRACKING_CLICK_BURST_SECONDS * MS_PER_SECOND);
    await classifyAll(workspaceId);
    const triggering = (await classifiedOf(workspaceId)).filter((each) =>
      triggersAutomations(each.label as "person" | "likely_person" | "machine"),
    );
    expect(triggering.map((each) => [each.kind, each.reason])).toEqual([["click", "browser"]]);
  });

  it("AC-F047-3 a reply upgrades that message's earlier opens to A person", async () => {
    const { workspaceId, host, open, message, mailbox } = await sentFollowUp();
    clock.advance(MS_PER_SECOND);
    await hit(host, open, { userAgent: AGENTS.applePrivacy });
    clock.advance(30 * MINUTE);
    await hit(host, open, { userAgent: AGENTS.applePrivacy });
    await hit(host, open, { userAgent: AGENTS.outlook });
    await classifyAll(workspaceId);
    expect((await labelsOf(workspaceId)).map((each) => each.label)).toEqual([
      "machine",
      "likely_person",
      "likely_person",
    ]);

    clock.advance(MINUTE);
    // Automatic mail is not a reply: nothing changes.
    const autoReply = await storedReply(workspaceId, message);
    await triaged(workspaceId, autoReply, mailbox.mailboxId, "out_of_office");
    expect((await labelsOf(workspaceId)).map((each) => each.label)).not.toContain("person");

    const reply = await storedReply(workspaceId, message);
    clock.advance(MINUTE);
    await hit(host, open, { userAgent: AGENTS.outlook });
    await triaged(workspaceId, reply, mailbox.mailboxId, "interested");
    await classifyAll(workspaceId);
    expect(await labelsOf(workspaceId)).toEqual([
      { kind: "open", linkPosition: null, label: "person", reason: "reply" },
      { kind: "open", linkPosition: null, label: "person", reason: "reply" },
      { kind: "open", linkPosition: null, label: "person", reason: "reply" },
      // After the reply: labelled by the rules.
      { kind: "open", linkPosition: null, label: "likely_person", reason: "unknown_client" },
    ]);
    const upgrades = (await classifiedOf(workspaceId)).filter((each) => each.reason === "reply");
    expect(upgrades.map((each) => each.previous)).toEqual([
      "machine",
      "likely_person",
      "likely_person",
    ]);
    // Triaged again (a person corrects the label): nothing is upgraded twice.
    await triaged(workspaceId, reply, mailbox.mailboxId, "meeting_request");
    expect(
      (await classifiedOf(workspaceId)).filter((each) => each.reason === "reply"),
    ).toHaveLength(3);
  });

  it("AC-F047-3 a reply without In-Reply-To upgrades the opens of the thread's last sent message", async () => {
    const { workspaceId, host, open, message, mailbox } = await sentFollowUp();
    clock.advance(30 * MINUTE);
    await hit(host, open, { userAgent: AGENTS.outlook });
    await classifyAll(workspaceId);
    clock.advance(MINUTE);
    const threadId = await threaded(workspaceId, message.id);
    const reply = await storedReply(workspaceId, message, { inReplyTo: false, threadId });
    await triaged(workspaceId, reply, mailbox.mailboxId, "question");
    expect(await labelsOf(workspaceId)).toEqual([
      { kind: "open", linkPosition: null, label: "person", reason: "reply" },
    ]);
  });
});
