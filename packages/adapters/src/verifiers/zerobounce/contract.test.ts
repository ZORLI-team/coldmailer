// T-050: the ZeroBounce verifier adapter passes the shared verifier contract
// (CL-TEST-03) against the fake ZeroBounce from @ce/testing; nothing reaches
// ZeroBounce.
import { createFakeZeroBounce, FAKE_ZEROBOUNCE_KEY } from "@ce/testing/fakes/zerobounce";
import { runVerifierContract } from "../contract/suite.ts";
import { createZeroBounceAdapter } from "./adapter.ts";

const WRONG_KEY = "zb-wrong-key-1111111111";
const STATUS = { valid: "valid", risky: "catch-all", invalid: "invalid" } as const;

runVerifierContract("ZeroBounce", () => {
  const fake = createFakeZeroBounce();
  const build = (apiKey: string) =>
    createZeroBounceAdapter({ config: {}, apiKey, fetch: fake.fetch });
  return {
    adapter: build(FAKE_ZEROBOUNCE_KEY),
    withWrongKey: build(WRONG_KEY),
    secrets: [FAKE_ZEROBOUNCE_KEY, WRONG_KEY],
    answer(address, verdict) {
      fake.statuses.set(address, STATUS[verdict]);
    },
    fail(failure) {
      if (failure === "offline") fake.offline = true;
      else if (failure === "key_refused") fake.failures.push("no_credits");
      else if (failure === "busy") fake.failures.push("rate_limited");
      else fake.failures.push("garbled");
    },
  };
});
