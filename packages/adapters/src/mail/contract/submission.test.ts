// CR-139: which failures after a message is handed to its provider may have sent it.
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { MAIL_ERRORS } from "./errors.ts";
import { handOver, maybeSent } from "./submission.ts";

const failed = (code: (typeof MAIL_ERRORS)[keyof typeof MAIL_ERRORS], details = {}) =>
  new AppError(code, { details });

describe("the hand over to the provider", () => {
  it("CR-139 a lost answer, a server error or an unreadable answer may have sent the message", () => {
    expect(maybeSent(failed(MAIL_ERRORS.unavailable, { reason: "timeout" }))).toBe(true);
    expect(maybeSent(failed(MAIL_ERRORS.unavailable, { status: 502 }))).toBe(true);
    expect(maybeSent(failed(MAIL_ERRORS.badResponse))).toBe(true);
    expect(maybeSent(new TypeError("socket closed"))).toBe(true);
  });

  it("CR-139 a clear refusal, a 503 or an SMTP reply means nothing was sent", () => {
    expect(maybeSent(failed(MAIL_ERRORS.rejected))).toBe(false);
    expect(maybeSent(failed(MAIL_ERRORS.rateLimited))).toBe(false);
    expect(maybeSent(failed(MAIL_ERRORS.unauthorized))).toBe(false);
    expect(maybeSent(failed(MAIL_ERRORS.unavailable, { status: 503 }))).toBe(false);
    expect(maybeSent(failed(MAIL_ERRORS.unavailable, { during: "data_end", reply: 451 }))).toBe(
      false,
    );
  });

  it("CR-139 turns a failure that may have sent into mail.outcome_unknown, which is not retried", async () => {
    const lost = handOver(() => Promise.reject(failed(MAIL_ERRORS.unavailable, { status: 500 })));
    await expect(lost).rejects.toMatchObject({ code: "mail.outcome_unknown", kind: "permanent" });
    const refused = handOver(() => Promise.reject(failed(MAIL_ERRORS.rejected)));
    await expect(refused).rejects.toMatchObject({ code: "mail.rejected" });
    await expect(handOver(() => Promise.resolve("ok"))).resolves.toBe("ok");
  });
});
