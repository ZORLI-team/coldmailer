/**
 * A fake Browser Run binding (`BROWSER`): the `content` quick action over
 * scripted pages, answered the way Browser Run answers it (a JSON envelope
 * with the rendered HTML and the page's status, title and final address,
 * or an error envelope). Records every action asked. No browser runs and
 * no host is reached.
 */

export interface FakePage {
  readonly html: string;
  /** The page's HTTP status as Browser Run reports it; 200 by default. */
  readonly status?: number;
  /** Where the browser ended up after redirects; the address asked by default. */
  readonly finalUrl?: string;
  readonly title?: string;
}

export interface FakeBrowserCall {
  readonly action: string;
  readonly options: Readonly<Record<string, unknown>>;
}

export interface FakeBrowserRun {
  /** The binding to hand the code under test. */
  readonly binding: {
    quickAction(action: "content", options: object): Promise<Response>;
  };
  readonly asked: FakeBrowserCall[];
  page(url: string, page: FakePage): void;
  /** Browser Run itself fails for `url` with this status (422 when the site crashed, 429...). */
  fail(url: string, status: number): void;
  reset(): void;
}

const UNPROCESSABLE = 422;
const BAD_REQUEST = 400;

function failure(status: number, message: string): Response {
  return Response.json({ success: false, errors: [{ message, code: status }] }, { status });
}

export function fakeBrowserRun(): FakeBrowserRun {
  const pages = new Map<string, FakePage>();
  const failures = new Map<string, number>();
  const asked: FakeBrowserCall[] = [];
  const binding = {
    quickAction(action: string, options: object): Promise<Response> {
      const asking: Readonly<Record<string, unknown>> = { ...options };
      asked.push({ action, options: asking });
      const url = typeof asking["url"] === "string" ? asking["url"] : undefined;
      if (action !== "content" || url === undefined)
        return Promise.resolve(failure(BAD_REQUEST, "Only the content action is faked"));
      const failed = failures.get(url);
      if (failed !== undefined) return Promise.resolve(failure(failed, "Scripted failure"));
      const page = pages.get(url);
      if (page === undefined)
        return Promise.resolve(failure(UNPROCESSABLE, "net::ERR_NAME_NOT_RESOLVED"));
      return Promise.resolve(
        Response.json({
          success: true,
          result: page.html,
          meta: {
            status: page.status ?? 200,
            title: page.title ?? "",
            finalUrl: page.finalUrl ?? url,
          },
        }),
      );
    },
  };
  return {
    binding,
    asked,
    page(url, page) {
      pages.set(url, page);
    },
    fail(url, status) {
      failures.set(url, status);
    },
    reset() {
      pages.clear();
      failures.clear();
      asked.length = 0;
    },
  };
}
