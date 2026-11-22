/**
 * `@ce/testing/fixtures/triage`: what triage's tests (F-027) run against.
 *
 * - `referenceTriageServer()`: a fake model server whose chat completions
 *   answer every triage prompt with `referenceTriage`, a deterministic
 *   keyword stand-in for the classifier (not a model, never shipped), so
 *   the evaluation and the Workers tests run the whole pipeline offline;
 * - `parseEvalLines` and `evalCaseSchema`: the labelled reply format of
 *   docs/EVALUATION-DATA.md, one JSON object per line.
 */
import { z } from "zod";
import type { Clock } from "../../clock/index.ts";
import { createFakeModelServer, type FakeModelServer } from "../../models/index.ts";
import { referenceTriage } from "./reference.ts";

export { quotedReply, referenceTriage, type ReferenceAnswer } from "./reference.ts";

const chatRequest = z.object({
  messages: z.array(z.object({ role: z.string(), content: z.unknown() })),
});

function lastUserText(body: unknown): string | null {
  const parsed = chatRequest.safeParse(body);
  if (!parsed.success) return null;
  const user = parsed.data.messages.filter((message) => message.role === "user").at(-1);
  return typeof user?.content === "string" ? user.content : null;
}

/** A fake model server that answers triage prompts with the reference stand-in. */
export function referenceTriageServer(options: { clock?: Clock } = {}): FakeModelServer {
  const server = createFakeModelServer(options);
  return {
    ...server,
    async fetch(input, init) {
      const request = new Request(input, init);
      if (request.method === "POST" && request.url.endsWith("/chat/completions")) {
        const prompt = lastUserText(await request.clone().json());
        if (prompt?.includes('<untrusted label="reply">') === true)
          server.reply({ content: { ...referenceTriage(prompt) } });
      }
      return server.fetch(request);
    },
  };
}

const day = z.iso.date();

/** One labelled reply (docs/EVALUATION-DATA.md). */
export const evalCaseSchema = z.object({
  id: z.string().min(1),
  language: z.string().min(2),
  last_sent: z.string(),
  reply: z.string().min(1),
  intent: z.enum([
    "interested",
    "meeting_request",
    "question",
    "objection",
    "not_now",
    "not_interested",
    "out_of_office",
    "referral",
    "wrong_person",
    "unsubscribe",
    "auto_reply",
  ]),
  return_date: day.nullable().optional(),
  referral_email: z.string().nullable().optional(),
  synthetic: z.boolean().optional(),
});
export type EvalCase = z.output<typeof evalCaseSchema>;

/** Reads a `.jsonl` set; a bad line throws, naming its file and line. */
export function parseEvalLines(text: string, file: string): EvalCase[] {
  return text
    .split("\n")
    .map((line, index) => [line.trim(), index + 1] as const)
    .filter(([line]) => line !== "")
    .map(([line, number]) => {
      const parsed = evalCaseSchema.safeParse(JSON.parse(line));
      if (!parsed.success) throw new Error(`${file}:${number} is not a labelled reply`);
      return parsed.data;
    });
}
