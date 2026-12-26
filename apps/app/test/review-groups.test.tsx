// CR-185: first emails that passed every check are approved in a group on
// the Review screen: read the sample one click at a time, then approve the
// rest, stop and send them back, or take the approvals back.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  allRead,
  emailGroup,
  GROUP_ID,
  groupAction,
  groupRoutes,
  GROUPS,
  sampled,
  START,
} from "./fixtures/email-groups.ts";
import { ACCESS, access } from "./fixtures/attributes.ts";
import { CAMPAIGN_ID } from "./fixtures/campaigns.ts";
import { apiError, installNetwork, json, type Routes } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { APPROVE, DANIEL, RHEA, reviewItem, RUN } from "./fixtures/review.ts";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

beforeEach(() => {
  resetSdk();
});

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

/** Opens the group; its answer is what `group` returns at that moment. */
function openGroup(group: () => unknown, extra: Routes = {}) {
  const network = installNetwork(groupRoutes(group, extra));
  renderAppAt(`/review?group=${GROUP_ID}`);
  return network;
}

const press = async (name: string) => {
  await userEvent.click(await screen.findByRole("button", { name }));
};

describe("offering a group on the Review screen", () => {
  it("CR-185 says how many passed, starts the group and opens it", async () => {
    const network = installNetwork(
      groupRoutes(emailGroup, { [START]: () => json(201, emailGroup()) }),
    );
    renderAppAt("/review");
    await screen.findByText("Approve 21 first emails for Agencies in Europe together");
    screen.getByText(
      "They passed every check. Read 20 of them, picked at random. If they are all good, approve the rest at once.",
    );
    expect(await violations()).toEqual([]);
    await press("Start reading");
    await screen.findByRole("heading", { level: 1, name: "First emails for Agencies in Europe" });
    expect(network.sent(START)[0]?.body).toEqual({ campaignId: CAMPAIGN_ID, writtenWith: "v1" });
  });

  it("CR-185 a group being read is opened again, not started twice, and earlier ones are listed", async () => {
    const { id, campaignId, campaignName, writtenWith, emails, startedAt } = emailGroup();
    const group = { id, campaignId, campaignName, writtenWith, emails, startedAt };
    installNetwork(
      groupRoutes(emailGroup, {
        [GROUPS]: () =>
          json(200, {
            possible: [{ campaignId, campaignName, writtenWith, emails }],
            groups: [
              { ...group, status: "reading" },
              { ...group, id: `${id.slice(0, -1)}2`, status: "sent_back", emails: 9 },
            ],
          }),
      }),
    );
    renderAppAt("/review");
    const open = await screen.findByRole("link", { name: "Go on reading" });
    expect(open.getAttribute("href")).toContain(GROUP_ID);
    expect(screen.queryByRole("button", { name: "Start reading" })).toBeNull();
    const earlier = screen.getByRole("link", { name: "9 first emails for Agencies in Europe" });
    expect(earlier.closest("li")?.textContent).toContain("sent back to be written again");
  });

  it("CR-185 someone who may not approve is offered no group", async () => {
    installNetwork(groupRoutes(emailGroup, { [ACCESS]: access(["threads.read_shared"]) }));
    renderAppAt("/review");
    await screen.findByRole("region", { name: "Waiting for review" });
    await screen.findAllByText("Northwind Studio");
    expect(screen.queryByText(/passed every check/)).toBeNull();
  });
});

describe("reading a group's sample", () => {
  it("CR-185 one click approves an email into the group's campaign and opens the next one", async () => {
    let group = emailGroup();
    const network = openGroup(() => group, {
      [APPROVE]: () => {
        group = emailGroup(
          { sample: [sampled(DANIEL, "approved"), sampled(RHEA)] },
          { toRead: 1, read: 1 },
        );
        return json(200, {
          contactId: DANIEL,
          runId: RUN,
          enrollmentId: "enr_01JD0000000000000000000001",
        });
      },
    });
    await screen.findByText(/0 of 2 read and approved\./);
    screen.getByText(/The other 19 are approved after that\. You do not read them\./);
    const pane = within(await screen.findByRole("region", { name: "Prospect" }));
    await pane.findByRole("heading", { level: 2, name: "Northwind Studio" });
    expect(await violations()).toEqual([]);
    await userEvent.click(pane.getByRole("button", { name: "Approve" }));
    await screen.findByRole("heading", { level: 2, name: "Blue Kettle Marketing" });
    await screen.findByText(/1 of 2 read and approved\./);
    expect(network.sent(APPROVE)[0]?.body).toEqual({
      runId: RUN,
      writtenAt: reviewItem().writtenAt,
      campaignId: CAMPAIGN_ID,
    });
  });

  it("CR-185 an email that cannot be approved says why, and stays open", async () => {
    openGroup(emailGroup, { [APPROVE]: () => apiError(409, "review.being_rewritten") });
    await press("Approve");
    await screen.findByText(/an agent is writing it again/);
    screen.getByRole("heading", { level: 2, name: "Northwind Studio" });
  });

  it("CR-185 emails that left the group are listed with the reason", async () => {
    openGroup(() =>
      emailGroup(
        {
          left: [
            sampled(RHEA, "left", "changed"),
            { ...sampled(DANIEL, "left", "review.not_enrollable"), companyName: "Kiln and Co" },
          ],
        },
        { left: 2 },
      ),
    );
    const summary = await screen.findByText("2 emails left this group and need their own approval");
    const items = within(summary.closest("details") ?? document.body).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Blue Kettle Marketing: changed since, or decided on",
      "Kiln and Co: the address cannot be written to",
    ]);
  });
});

describe("deciding on the rest of a group", () => {
  it("CR-185 the rest is approved with one click once the sample is, then can be taken back", async () => {
    let group = allRead();
    const network = openGroup(() => group, {
      [groupAction("approve")]: () => {
        group = allRead(
          { status: "approved", mayApproveRest: false, mayUndo: true },
          { rest: 0, approvedTogether: 19, unsent: 20 },
        );
        return json(202, group);
      },
      [groupAction("undo")]: () => {
        group = allRead({ status: "undone", mayApproveRest: false }, { rest: 0 });
        return json(202, group);
      },
    });
    await press("Approve the other 19");
    await screen.findByText("21 first emails approved");
    expect(network.sent(groupAction("approve"))[0]?.body).toEqual({});
    await press("Take back the 20 not sent yet");
    await screen.findByText("Approvals taken back");
  });

  it("CR-185 a changed email asks whether the others need the change too", async () => {
    const network = openGroup(() => allRead({}, { edited: 1 }), {
      [groupAction("approve")]: () => json(202, allRead({ status: "approving" })),
    });
    await screen.findByText("You changed 1 email while reading");
    expect(screen.queryByRole("button", { name: "Approve the other 19" })).toBeNull();
    await press("It was only there: approve the other 19");
    await waitFor(() => {
      expect(network.sent(groupAction("approve"))[0]?.body).toEqual({ editsOnlyThere: true });
    });
  });

  it("CR-185 stopping keeps the reason, and sends the rest back with it", async () => {
    let group = emailGroup();
    const network = openGroup(() => group, {
      [groupAction("stop")]: () => {
        group = emailGroup({
          status: "stopped",
          stopReason: "by_person",
          note: "Too formal",
          maySendBack: true,
        });
        return json(200, group);
      },
      [groupAction("send-back")]: () => {
        group = emailGroup({ status: "sent_back", note: "Too formal" });
        return json(200, group);
      },
    });
    await press("Something is wrong with these");
    const stop = await screen.findByRole("button", { name: "Stop approving them together" });
    expect(stop.hasAttribute("disabled")).toBe(true);
    await userEvent.type(screen.getByRole("textbox", { name: "What is wrong?" }), "Too formal");
    await userEvent.click(stop);
    await screen.findByText("0 emails are approved. 21 wait in Review.");
    expect(network.sent(groupAction("stop"))[0]?.body).toEqual({ note: "Too formal" });
    expect(await violations()).toEqual([]);
    await press("Send 21 back to be written again");
    await screen.findByText("Your agents write these emails again");
    expect(network.sent(groupAction("send-back"))[0]?.body).toEqual({ note: "Too formal" });
  });

  it("CR-185 a rejection stopped it, and what is refused says why", async () => {
    openGroup(() => emailGroup({ status: "stopped", stopReason: "rejected", maySendBack: true }), {
      [groupAction("send-back")]: () => apiError(409, "email_group.no_agents"),
    });
    await screen.findByText("Stopped, because you rejected one of them");
    await userEvent.type(
      screen.getByRole("textbox", { name: "What should your agents change?" }),
      "Shorter",
    );
    await press("Send 21 back to be written again");
    await screen.findByText(/Your agents do not write first emails yet/);
  });

  it("CR-185 shows how far the approving is, and can be asked to go on", async () => {
    const network = openGroup(
      () =>
        allRead({ status: "approving", mayApproveRest: false }, { rest: 9, approvedTogether: 10 }),
      { [groupAction("approve")]: () => json(202, allRead({ status: "approving" })) },
    );
    await screen.findByText("Approving the rest: 12 of 21 done");
    await press("Go on");
    await waitFor(() => {
      expect(network.sent(groupAction("approve"))).toHaveLength(1);
    });
    // CR-222: what is not approved yet can still be stopped.
    await press("Something is wrong with these");
    await screen.findByRole("button", { name: "Stop approving them together" });
  });
});
