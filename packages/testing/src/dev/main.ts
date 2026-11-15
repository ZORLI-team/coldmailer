/**
 * `pnpm dev` entry for @ce/testing: serves the fake BuildBase (seeded with
 * demo people and workspaces) and the fake model server on local ports, so
 * the app and the API run with no outside account. Ports come from
 * FAKE_BUILDBASE_PORT and FAKE_MODELS_PORT, defaulting to the fixtures.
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

process.stdout.write(
  [
    `fake BuildBase ready at ${fakes.urls.buildbase} (org ${fakes.buildbase.config.orgId})`,
    `fake models ready at ${fakes.urls.models}`,
    "",
  ].join("\n"),
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void fakes.close().then(() => process.exit(0));
  });
}
