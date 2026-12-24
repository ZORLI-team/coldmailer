// CR-183: what a tool answers when a route refuses its call. The route's own
// details (which fields are wrong, how long to wait) and the correlation id
// reach the agent, and the route's failure kind says whether to try again.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { AgentToolError } from "../platform/buildbase/index.ts";
import { callTool } from "./fixtures/mcp.ts";
import { answered, APP, OFFER, outreachTeam, refusal } from "./fixtures/outreach.ts";
import { workspaceApi, type OutreachToolContext } from "./workspace-api.ts";

const api = useWebhooksApi();
const CORRELATION = newId("cor");

/** The tool error for a route that answers `status` with `body`. */
async function errorFor(status: number, body: string): Promise<AgentToolError> {
  const ctx = {
    auth: { sessionId: "fake-session" },
    custom: {
      dispatch: () => Promise.resolve(new Response(body, { status })),
      origin: "https://api.example.com",
      correlationId: CORRELATION,
      appOrigin: APP,
    },
  } as unknown as OutreachToolContext;
  const thrown: unknown = await workspaceApi(ctx, "fake-workspace")
    .get("/v1/offers")
    .catch((error: unknown) => error);
  if (!(thrown instanceof AgentToolError)) throw new Error("expected a tool error");
  return thrown;
}

const refused = (error: Record<string, unknown>) => JSON.stringify({ error });

describe("a refused tool call", () => {
  it("CR-183 names the fields that are wrong, and the reference that finds the call in the logs", async () => {
    const t = await outreachTeam(api);
    const offer = await answered(api, t.memberToken, "create_offer", { offer: OFFER });
    const answer = await callTool(api, t.memberToken, "manage_offer_answers", {
      action: "add",
      id: String(offer["id"]),
      body: { question: "Does it work with Xero?" },
    });
    const { code, details } = refusal(answer);
    expect(code).toBe("bad_request");
    expect(details).toEqual({
      code: "validation.invalid_input",
      source: "json",
      issues: ["answer: invalid_type"],
      reference: expect.stringMatching(/^cor_/) as string,
    });
    expect(answer.content?.map((part) => part.text).join("\n")).toContain(
      "The request is not valid. Fix these fields: answer: invalid_type.",
    );
  });

  it("CR-183 says how long to wait when the route does", async () => {
    const error = await errorFor(
      429,
      refused({
        code: "http.rate_limited",
        kind: "retryable",
        message: "Too many requests.",
        details: { retryAfterSeconds: 60 },
        correlationId: CORRELATION,
      }),
    );
    expect(error).toMatchObject({ code: "rate_limited", retryable: true, retryAfter: 60 });
    expect(error.message).toBe("Too many requests. Try again in 60 seconds.");
    expect(error.details).toEqual({
      code: "http.rate_limited",
      retryAfterSeconds: 60,
      reference: CORRELATION,
    });
  });

  it("CR-183 does not tell an agent to retry a failure that will not pass", async () => {
    const error = await errorFor(
      503,
      refused({
        code: "config.not_configured",
        kind: "permanent",
        message: "Not set up.",
        details: {},
      }),
    );
    expect(error).toMatchObject({ code: "unavailable", retryable: false });
  });

  it("CR-183 keeps the error's own code when a detail has the same name", async () => {
    const error = await errorFor(
      409,
      refused({
        code: "resource.conflict",
        kind: "permanent",
        message: "Changed.",
        details: { code: "other", version: 3 },
      }),
    );
    expect(error.details).toEqual({ code: "resource.conflict", version: 3 });
  });

  it("CR-183 still answers when the route's body is not JSON", async () => {
    const error = await errorFor(502, "<html>");
    expect(error).toMatchObject({
      code: "server_error",
      retryable: true,
      details: { code: "unknown" },
    });
  });
});
