// @ts-check
/**
 * Removes .astro/, the types Astro writes beside the site on each build. The
 * site's own tsconfig does not need them, and the repository's ESLint config
 * (which may not be edited by T-068, CR-099) would lint the generated files.
 */
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

rmSync(fileURLToPath(new URL("../.astro", import.meta.url)), { recursive: true, force: true });
