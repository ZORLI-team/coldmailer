/**
 * Names that look like the brand but are identifiers: they must NOT follow
 * a rebrand (CR-120, docs/self-hosting/branding.md). Existing instances
 * already hold resources, secrets and sent links made with them.
 *
 * The other fixed identifiers stay beside the code that uses them, each with
 * the same warning: the key-derivation info strings (`coldmailer:vault:…`,
 * `coldmailer:data_key:…`, `coldmailer:unsubscribe-token:1`,
 * `coldmailer:tracking-token:1`, `coldmailer:mcp-agent-token:1`), the
 * `Coldmailer-*` webhook headers and `coldmailer-setup-check`.
 */

/**
 * The default start of every Cloudflare resource and Worker name an instance
 * creates (`<prefix>-api`, `<prefix>-app`, `<prefix>-db`, ...). The setup and
 * domains scripts default to it, and the setup wizard names the API Worker
 * with it when the deployment does not say. Instances made before a rebrand
 * keep their names, so this never changes with the brand.
 */
export const DEFAULT_RESOURCE_PREFIX = "coldmailer";

/**
 * Names the product had before (D-014, CR-149). When it is renamed, add the
 * old name and the old slug here: the tests then list every line of the code
 * and the docs that still calls the product by one of them. Identifiers that
 * contain an old name (`coldmailer-api`, `coldmailer:vault:…`) are not names
 * and stay.
 */
export const FORMER_NAMES: readonly string[] = Object.freeze(["Footnote", "coldmailer"]);
