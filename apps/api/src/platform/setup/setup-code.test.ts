// T-077: the one-time setup code that replaces a person-set SETUP_TOKEN (D-024, F-009).
import { SETUP_CODE_CHARACTERS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { describe, expect, it } from "vitest";
import { storedText, useSetupHarness } from "./fixtures/setup.ts";
import { newSetupCode, normaliseSetupCode, SETUP_CODE_BITS, setupCodeHash } from "./setup-code.ts";
import { setupOf } from "./worker.ts";

const harness = useSetupHarness();
const RETURN_URL = "https://api.example.com/";

/** Setup on a Worker with no SETUP_TOKEN, its log lines captured. */
function codeSetup(env: object = { ...harness.workerEnv, SETUP_TOKEN: undefined }) {
  const lines: Record<string, unknown>[] = [];
  const logger = createLogger({
    correlationId: newId("cor"),
    sink: (_level, line) => lines.push(JSON.parse(line) as Record<string, unknown>),
  });
  const setup = setupOf({ ...harness.workerEnv, ...env }, logger);
  const codes = () =>
    lines.flatMap((line) => (typeof line["setupCode"] === "string" ? [line["setupCode"]] : []));
  return { setup, lines, codes };
}

async function errorCode(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return "no error";
}

describe("the setup code", () => {
  it("AC-F009-3 D-024 is random, grouped for reading and carries at least 100 bits", () => {
    const codes = new Set(Array.from({ length: 50 }, () => newSetupCode()));
    expect(codes.size).toBe(50);
    for (const code of codes) {
      expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
      expect(normaliseSetupCode(code)).toHaveLength(SETUP_CODE_CHARACTERS);
    }
    expect(SETUP_CODE_BITS).toBeGreaterThanOrEqual(100);
  });

  it("AC-F009-3 D-024 accepts the code however it is typed", async () => {
    expect(normaliseSetupCode(" ab0de-fgh1j ")).toBe("AB0DEFGH1J");
    expect(normaliseSetupCode("o-I-l")).toBe("011");
    expect(await setupCodeHash("7kq2m-x9d4p")).toBe(await setupCodeHash("7KQ2MX9D4P"));
    expect(await setupCodeHash("7KQ2M")).not.toBe(await setupCodeHash("7KQ2N"));
  });

  it("AC-F009-3 D-024 is issued once at first boot, written only to the logs, and stored only as a hash", async () => {
    const { setup, lines, codes } = codeSetup();
    await setup.issueSetupCode();
    await setup.issueSetupCode();
    await codeSetup().setup.issueSetupCode();
    expect(codes()).toHaveLength(1);
    const [code = ""] = codes();
    expect(lines.find((line) => line["setupCode"] === code)?.["msg"]).toMatch(/setup page/);
    const text = await storedText();
    expect(text).not.toContain(code);
    expect(text).not.toContain(normaliseSetupCode(code));
    expect(text).toContain(await setupCodeHash(code));
  });

  it("AC-F009-3 D-024 of two first requests at once, exactly one issues a code", async () => {
    const runs = Array.from({ length: 3 }, () => codeSetup());
    await Promise.all(runs.map((run) => run.setup.issueSetupCode()));
    expect(runs.flatMap((run) => run.codes())).toHaveLength(1);
  });

  it("AC-F009-3 D-024 opens setup until the first admin signs in, then never again", async () => {
    const { setup, codes } = codeSetup();
    await setup.issueSetupCode();
    const [code = ""] = codes();
    expect(await errorCode(() => setup.checkToken("WRONG-CODE0-00000-00000"))).toBe(
      "setup.invalid_token",
    );
    expect(await errorCode(() => setup.checkToken(code.toLowerCase()))).toBe("no error");
    expect((await setup.publicStatus()).access).toBe("setup_code");
    await setup.saveBuildBase(harness.credentials(), { via: "token" }, RETURN_URL);
    expect(await setup.claimFirstAdmin("usr_owner", newId("cor"), code)).toBe(true);
    expect(await errorCode(() => setup.checkToken(code))).toBe("setup.token_retired");
    expect((await setup.publicStatus()).access).toBe("admin");
  });

  it("AC-F009-3 D-024 SETUP_TOKEN, when set, overrides the code: no code is issued and only the token works", async () => {
    const { setup, codes } = codeSetup(harness.workerEnv);
    await setup.issueSetupCode();
    expect(codes()).toEqual([]);
    expect((await setup.publicStatus()).access).toBe("setup_token");
    expect(await errorCode(() => setup.checkToken(harness.setupToken))).toBe("no error");

    const withoutToken = codeSetup();
    await withoutToken.setup.issueSetupCode();
    const [code = ""] = withoutToken.codes();
    expect(await errorCode(() => setup.checkToken(code))).toBe("setup.invalid_token");
  });

  it("AC-F008-4 D-024 the public status says whether MASTER_KEY is usable before anyone enters the code", async () => {
    expect(await codeSetup().setup.publicStatus()).toEqual({
      status: "required",
      adminClaimed: false,
      access: "setup_code",
      vaultReady: true,
    });
    const missing = codeSetup({ ...harness.workerEnv, SETUP_TOKEN: undefined, MASTER_KEY: "" });
    expect((await missing.setup.publicStatus()).vaultReady).toBe(false);
  });
});
