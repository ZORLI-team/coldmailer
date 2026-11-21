/**
 * A fake Slack incoming webhook for tests: one webhook URL that answers
 * `ok`, or the status and code a test sets, and records every post. Nothing
 * reaches Slack. The URL is made up, never a real webhook.
 */
export const FAKE_SLACK_WEBHOOK =
  "https://hooks.slack.com/services/T0FAKE00/B0FAKE00/fakeSecret000000";

export interface FakeSlack {
  readonly url: string;
  /** The `text` of every post, in order. */
  readonly posts: string[];
  /** Every URL a request went to, in order. */
  readonly requested: string[];
  /** The next answers: a status and Slack's code; `ok` once they run out. */
  readonly answers: { status: number; body: string }[];
  /** Throw on the next requests, as a network failure would. */
  failing: boolean;
  readonly fetch: typeof fetch;
}

export function createFakeSlack(url: string = FAKE_SLACK_WEBHOOK): FakeSlack {
  const fake: FakeSlack = {
    url,
    posts: [],
    requested: [],
    answers: [],
    failing: false,
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      fake.requested.push(request.url);
      if (fake.failing) throw new TypeError("network down");
      if (request.url !== url) return new Response("no_service", { status: 404 });
      const body: unknown = await request.json();
      const text =
        typeof body === "object" && body !== null && "text" in body && typeof body.text === "string"
          ? body.text
          : "";
      const answer = fake.answers.shift();
      if (answer !== undefined) return new Response(answer.body, { status: answer.status });
      fake.posts.push(text);
      return new Response("ok", { status: 200 });
    },
  };
  return fake;
}
