/**
 * Names that look like the brand but are identifiers: they must NOT follow
 * a rebrand (CR-120, docs/self-hosting/branding.md). Existing instances
 * already hold resources, secrets and sent links made with them.
 *
 * The other fixed identifiers stay beside the code that uses them, each with
 * the same warning: the key-derivation info strings (`coldmailer:vault:…`,
 * `coldmailer:data_key:…`, `coldmailer:unsubscribe-token:1`,
 * `coldmailer:tracking-token:1`, `coldmailer:mcp-agent-token:1`) and
 * `coldmailer-setup-check`, which keep the project's first name, and the
 * `Zorli-*` webhook headers.
 */

/**
 * The default start of every Cloudflare resource and Worker name an instance
 * creates (`<prefix>-api`, `<prefix>-app`, `<prefix>-db`, ...). The setup and
 * domains scripts default to it, and the setup wizard names the API Worker
 * with it when the deployment does not say. It does not read the brand: it
 * was `coldmailer` until CR-152 changed it on purpose, before any launch.
 * An instance keeps the prefix in its `wrangler.self-host.jsonc`.
 */
export const DEFAULT_RESOURCE_PREFIX = "zorli";

/**
 * Names the product had before (D-014, CR-149). When it is renamed, add the
 * old name and the old slug here: the tests then list every line of the code
 * and the docs that still calls the product by one of them. Identifiers that
 * contain an old name (`coldmailer-api`, `coldmailer:vault:…`) are not names
 * and stay.
 */
export const FORMER_NAMES: readonly string[] = Object.freeze(["Footnote", "coldmailer"]);
