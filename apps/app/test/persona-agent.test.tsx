// T-045: the persona agent's chat beside the persona editor (AC-F034-3,
// design/screens/Persona.dc.html) in jsdom: each message carries the
// persona as the editor holds it; the agent's draft fills the editor, and
// the person saves it as the next version; the pages it read and the parts
// it changed are named; it shows loading, empty and error states
// (CL-UI-04), and the screen passes axe.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  AGENT,
  CREATE,
  EMPTY_CONVERSATION,
  persona,
  PERSONA_ID,
  personaRoutes,
  RESET,
  SAVE,
  TELL,
  TELL_NEW,
} from "./fixtures/personas.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

beforeEach(() => {
  resetSdk();
});

const SITE = "https://invoicebot.example/";

/** The demo persona as the API answers it, as the agent's draft. */
function draftOf(overrides: Record<string, unknown> = {}) {
  const { name, titles, seniority, companies, signals, keywords, negatives, pains } = persona();
  const { disqualifiers, research } = persona();
  return {
    name,
    offerId: "ofr_01JD0000000000000000000001",
    titles,
    seniority,
    companies,
    signals,
    keywords,
    negatives,
    pains,
    disqualifiers,
    research,
    ...overrides,
  };
}

function answered(text: string, reply: string, draft: Record<string, unknown>, changed: string[]) {
  return {
    messages: [
      { number: 1, from: "person", text, at: 1, pages: [], changed: [] },
      {
        number: 2,
        from: "agent",
        text: reply,
        at: 2,
        pages: [{ url: SITE, title: "InvoiceBot for agencies" }],
        changed,
      },
    ],
    draft,
  };
}

async function chat() {
  return within(await screen.findByRole("region", { name: "Chat with the persona agent" }));
}

async function violations(): Promise<string[]> {
  const result = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((violation) => violation.id);
}

describe("the persona agent's chat", () => {
  it("AC-F034-3 the agent's draft fills the editor, and the person saves it as the next version", async () => {
    const changedDraft = draftOf({
      disqualifiers: {
        values: ["Fewer than 10 staff", "Already uses a payment-reminder tool"],
        why: "You asked to skip teams that already automate reminders.",
      },
    });
    const network = installNetwork(
      personaRoutes({
        [TELL]: () =>
          json(
            200,
            answered(
              "Skip anyone who already uses a reminder tool.",
              "Done. I added that to Skip when.",
              changedDraft,
              ["disqualifiers"],
            ),
          ),
        [SAVE]: () => json(200, persona({ version: 4, contentVersion: 4 })),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    const agent = await chat();
    expect(await agent.findByText(/No messages yet/)).toBeTruthy();
    await userEvent.type(
      agent.getByLabelText("Message"),
      "Skip anyone who already uses a reminder tool.",
    );
    await userEvent.click(agent.getByRole("button", { name: "Send" }));
    expect(await agent.findByText("Done. I added that to Skip when.")).toBeTruthy();
    expect(network.sent(TELL)[0]?.body).toMatchObject({
      text: "Skip anyone who already uses a reminder tool.",
      draft: {
        name: "Agency finance lead",
        offerId: "ofr_01JD0000000000000000000001",
        disqualifiers: { values: ["Fewer than 10 staff"] },
      },
    });
    expect(agent.getByText("Pages read: 1")).toBeTruthy();
    expect(
      agent
        .getByRole("link", { name: "InvoiceBot for agencies (opens in a new tab)" })
        .getAttribute("href"),
    ).toBe(SITE);
    expect(agent.getByText("Changed in the persona: Skip when. Check it, then save.")).toBeTruthy();
    const form = within(screen.getByRole("form", { name: "Persona" }));
    const skip = within(form.getByRole("group", { name: "Skip when" }));
    expect(skip.getByLabelText<HTMLInputElement>("Reason to skip 2").value).toBe(
      "Already uses a payment-reminder tool",
    );
    expect(await violations()).toEqual([]);
    await userEvent.click(form.getByRole("button", { name: "Save version 4" }));
    await waitFor(() => {
      expect(network.sent(SAVE)).toHaveLength(1);
    });
    expect(network.sent(SAVE)[0]?.body).toMatchObject({
      version: 3,
      disqualifiers: changedDraft.disqualifiers,
    });
  });

  it("AC-F034-3 on a new persona the agent's draft names it, and the person saves it as version 1", async () => {
    const drafted = draftOf({ offerId: null, name: "Bookkeeping firms" });
    const network = installNetwork(
      personaRoutes({
        [TELL_NEW]: () =>
          json(
            200,
            answered("We sell to bookkeepers.", "Here is a first draft.", drafted, ["name"]),
          ),
        [CREATE]: () => json(201, persona({ name: "Bookkeeping firms", version: 1 })),
      }),
    );
    renderAppAt("/personas/new");
    const agent = await chat();
    await userEvent.type(agent.getByLabelText("Message"), "We sell to bookkeepers.");
    await userEvent.click(agent.getByRole("button", { name: "Send" }));
    await agent.findByText("Here is a first draft.");
    expect(network.sent(TELL_NEW)[0]?.body).toMatchObject({ draft: { name: "", offerId: null } });
    const form = within(screen.getByRole("form", { name: "Persona" }));
    expect(form.getByLabelText<HTMLInputElement>("Name").value).toBe("Bookkeeping firms");
    await userEvent.click(form.getByRole("button", { name: "Save persona" }));
    await waitFor(() => {
      expect(network.sent(CREATE)).toHaveLength(1);
    });
    expect(network.sent(CREATE)[0]?.body).toMatchObject({ name: "Bookkeeping firms" });
  });

  it("AC-F034-3 an answer that changes nothing leaves the editor as it is; start over clears the chat", async () => {
    const network = installNetwork(
      personaRoutes({
        [TELL]: () =>
          json(200, {
            ...answered("Who else?", "Bookkeeping firms could fit too.", draftOf(), []),
          }),
        [RESET]: () => json(200, EMPTY_CONVERSATION),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    const agent = await chat();
    await userEvent.type(agent.getByLabelText("Message"), "Who else?");
    await userEvent.click(agent.getByRole("button", { name: "Send" }));
    await agent.findByText("Bookkeeping firms could fit too.");
    expect(agent.queryByText(/Changed in the persona/)).toBeNull();
    const form = within(screen.getByRole("form", { name: "Persona" }));
    expect(form.getByRole<HTMLButtonElement>("button", { name: "Save version 4" }).disabled).toBe(
      true,
    );
    await userEvent.click(agent.getByRole("button", { name: "Start over" }));
    expect(await agent.findByText(/No messages yet/)).toBeTruthy();
    expect(network.sent(RESET)).toHaveLength(1);
  });

  it("CL-UI-04 says when the conversation cannot load, and when the agent could not answer", async () => {
    const network = installNetwork(
      personaRoutes({
        [AGENT]: () => apiError(404, "persona.not_found"),
        [TELL]: () => apiError(422, "persona_agent.reply_failed"),
      }),
    );
    renderAppAt(`/personas/${PERSONA_ID}?tab=fits`);
    const agent = await chat();
    expect(
      await agent.findByText(
        "This persona does not exist, or its owner has not shared it with you.",
      ),
    ).toBeTruthy();
    network.routes[AGENT] = () => json(200, EMPTY_CONVERSATION);
    await userEvent.type(agent.getByLabelText("Message"), "Hello");
    await userEvent.click(agent.getByRole("button", { name: "Send" }));
    expect(await agent.findByText(/could not turn that into a persona draft/)).toBeTruthy();
    expect(agent.getByLabelText<HTMLInputElement>("Message").value).toBe("Hello");
    network.routes[TELL] = () => apiError(409, "persona_agent.busy");
    await userEvent.click(agent.getByRole("button", { name: "Send" }));
    expect(await agent.findByText(/still answering your last message/)).toBeTruthy();
  });
});
