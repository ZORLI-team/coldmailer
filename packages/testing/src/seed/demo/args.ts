/**
 * The command line of `pnpm seed:demo`. The seed writes only the local D1
 * database that `pnpm dev` uses (the API's `dev` environment), so it takes
 * no way to name another: `--remote` and every other flag Wrangler would
 * pass on to a remote database are refused with a reason.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";

export interface SeedDemoArgs {
  /** Where the local state lives, as Wrangler's `--persist-to`; Wrangler's default when absent. */
  persistTo?: string;
}

const REMOTE_FLAGS = ["--remote", "--preview", "--env", "-e", "--config", "-c"];

function refuse(message: string): AppError {
  return new AppError(CORE_ERRORS.invalidInput, { message });
}

export function parseSeedArgs(argv: readonly string[]): SeedDemoArgs {
  const args: SeedDemoArgs = {};
  for (let index = 0; index < argv.length; index += 1) {
    const [flag = "", inline] = (argv[index] ?? "").split(/=(.*)/s, 2);
    if (REMOTE_FLAGS.includes(flag))
      throw refuse(
        `The demo seed writes only the local database of \`pnpm dev\`; it refuses ${flag}, so it can never reach a remote database.`,
      );
    if (flag !== "--persist-to") throw refuse(`The demo seed does not know ${flag}.`);
    const value = inline ?? argv[index + 1];
    if (value === undefined || value === "" || value.startsWith("-"))
      throw refuse("--persist-to needs a folder.");
    if (inline === undefined) index += 1;
    args.persistTo = value;
  }
  return args;
}
