// T-047: the Exa discovery adapter passes the shared discovery contract
// (CL-TEST-03) against the fake Exa from @ce/testing; nothing reaches Exa.
import { createFakeExa, FAKE_EXA_KEY } from "@ce/testing/fakes/exa";
import { runDiscoveryContract } from "../contract/suite.ts";
import { createExaAdapter } from "./adapter.ts";

runDiscoveryContract("Exa", () => {
  const fake = createFakeExa();
  const build = (apiKey: string) => createExaAdapter({ config: {}, apiKey, fetch: fake.fetch });
  return {
    adapter: build(FAKE_EXA_KEY),
    withWrongKey: build("exa-wrong-key-1111111111"),
    secrets: [FAKE_EXA_KEY, "exa-wrong-key-1111111111"],
    suggest(results) {
      fake.results.splice(0, fake.results.length, ...results);
    },
    fail(failure) {
      if (failure === "offline") fake.offline = true;
      else if (failure === "key_refused") fake.failures.push("no_credits");
      else if (failure === "busy") fake.failures.push("rate_limited");
      else fake.failures.push("garbled");
    },
  };
});
