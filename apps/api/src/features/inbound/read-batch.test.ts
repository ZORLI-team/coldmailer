// CR-139: a batch too large to read in one answer is read one message at a
// time, so two big messages cannot stall a mailbox's reading.
import { SYNC_READ_BATCH_MESSAGES } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { ChangeBatch, ReadOptions } from "@ce/adapters";
import { MAIL_ANSWER_ERRORS } from "@ce/adapters/mail/smtp-imap";
import { describe, expect, it } from "vitest";
import { readBatch } from "./read-batch.ts";

const BATCH: ChangeBatch = { kind: "changes", messages: [], cursor: "next", more: true };

function adapter(failWhen: (limit: number) => AppError | null) {
  const limits: number[] = [];
  return {
    limits,
    readChanges(_cursor: string, options: ReadOptions) {
      limits.push(options.limit);
      const failure = failWhen(options.limit);
      return failure === null ? Promise.resolve(BATCH) : Promise.reject(failure);
    },
  };
}

describe("reading one batch", () => {
  it("CR-139 an answer too large to read is read again one message at a time", async () => {
    const tooLarge = adapter((limit) =>
      limit > 1 ? new AppError(MAIL_ANSWER_ERRORS.tooLarge) : null,
    );
    expect(await readBatch(tooLarge, "start")).toBe(BATCH);
    expect(tooLarge.limits).toEqual([SYNC_READ_BATCH_MESSAGES, 1]);
  });

  it("CR-139 any other failure is not retried here", async () => {
    const down = adapter(() => new AppError(CORE_ERRORS.unavailable));
    await expect(readBatch(down, "start")).rejects.toThrow(AppError);
    expect(down.limits).toEqual([SYNC_READ_BATCH_MESSAGES]);
  });
});
