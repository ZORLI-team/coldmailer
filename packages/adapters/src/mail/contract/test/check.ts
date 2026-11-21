/** The shape of one contract check, and the assertion the failure checks share. */
import { AppError } from "@ce/core/errors";
import { expect } from "vitest";
import type { MailErrorCode } from "../errors.ts";
import type { MailboxContractHarness, MailboxContractWorld } from "./harness.ts";

export interface ContractCheck {
  /** Stable, kebab-case: the suite's test names and the self-test refer to it. */
  readonly id: string;
  readonly title: string;
  run(world: MailboxContractWorld, harness: MailboxContractHarness): Promise<void>;
}

/** Asserts `call` fails with the mail error `code`, and that the error names no secret. */
export async function expectMailError(
  world: MailboxContractWorld,
  call: () => Promise<unknown>,
  code: MailErrorCode,
): Promise<void> {
  let error: unknown = null;
  try {
    await call();
  } catch (caught: unknown) {
    error = caught;
  }
  expect(error, `expected ${code}`).toBeInstanceOf(AppError);
  if (!(error instanceof AppError)) return;
  expect(error.code).toBe(code);
  const shown = `${error.message} ${JSON.stringify(error.toJSON())}`;
  for (const secret of world.secrets) expect(shown).not.toContain(secret);
}
