// T-050: the Hunter finder adapter passes the shared finder contract
// (CL-TEST-03) against the fake Hunter from @ce/testing; nothing reaches Hunter.
import { createFakeHunter, FAKE_HUNTER_KEY } from "@ce/testing/fakes/hunter";
import { runFinderContract } from "../contract/suite.ts";
import { createHunterAdapter } from "./adapter.ts";

const WRONG_KEY = "hunter-wrong-key-1111111111";

runFinderContract("Hunter", () => {
  const fake = createFakeHunter();
  const build = (apiKey: string) => createHunterAdapter({ config: {}, apiKey, fetch: fake.fetch });
  return {
    adapter: build(FAKE_HUNTER_KEY),
    withWrongKey: build(WRONG_KEY),
    secrets: [FAKE_HUNTER_KEY, WRONG_KEY],
    know(domain, fullName, address) {
      fake.know(domain, fullName, address, 91);
    },
    fail(failure) {
      if (failure === "offline") fake.offline = true;
      else if (failure === "key_refused") fake.failures.push("usage_exceeded");
      else if (failure === "busy") fake.failures.push("rate_limited");
      else fake.failures.push("garbled");
    },
  };
});
