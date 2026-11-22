/**
 * `pnpm dev` entry for @ce/testing: serves the fake BuildBase (seeded with
 * demo people and workspaces) and the fake model server on local ports, so
 * the app and the API run with no outside account. Ports come from
 * FAKE_BUILDBASE_PORT and FAKE_MODELS_PORT, defaulting to the fixtures. It
 * prints the fake BuildBase details to paste on the app's setup page (all
 * fake values, T-077), so a person can finish setup in a browser.
 */
import { FAKE_BUILDBASE_PORT, FAKE_MODELS_PORT } from "../fixtures/buildbase.ts";
import { seedDemo } from "../seed/index.ts";
import { serveFakes } from "../serve/index.ts";

function port(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    process.stderr.write(`${name} must be a port number, got "${raw}"\n`);
    process.exit(1);
  }
  return value;
}

const fakes = await serveFakes({
  buildbasePort: port("FAKE_BUILDBASE_PORT", FAKE_BUILDBASE_PORT),
  modelsPort: port("FAKE_MODELS_PORT", FAKE_MODELS_PORT),
  seed: (buildbase) => {
    seedDemo(buildbase);
  },
});

const { config } = fakes.buildbase;
process.stdout.write(
  [
    `fake BuildBase ready at ${fakes.urls.buildbase} (org ${config.orgId})`,
    `fake models ready at ${fakes.urls.models}`,
    "",
    "On the app's setup page (http://localhost:5173/setup), enter these fake BuildBase details:",
    `  BuildBase API address  ${fakes.urls.buildbase}`,
    `  Organisation id        ${config.orgId}`,
    `  Auth client id         ${config.clientId}`,
    `  Auth client secret     ${config.clientSecret}`,
    `  Organisation API token ${config.apiToken}`,
    `  Webhook secret         ${config.webhookSecret}`,
    'The setup code is in the API\'s output: look for "first-run setup code".',
    "",
  ].join("\n"),
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void fakes.close().then(() => process.exit(0));
  });
}
