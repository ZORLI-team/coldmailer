# Security policy

## Supported versions

coldmailer has not made a numbered release yet. Security fixes go to the `main` branch. If you self-host, keep your instance on the latest `main` and read [CHANGELOG.md](CHANGELOG.md) before each upgrade ([docs/self-hosting/upgrades.md](docs/self-hosting/upgrades.md)).

| Version        | Supported             |
| -------------- | --------------------- |
| `main`         | Yes                   |
| Anything older | No: upgrade to `main` |

## Reporting a vulnerability

Report it privately, never in a public issue, discussion or pull request.

1. Open the repository's **Security** tab and choose **Report a vulnerability**. This opens a private GitHub security advisory that only the maintainers can see.
2. If you cannot use GitHub, email [SECURITY EMAIL].

Include what an attacker could do, the steps to reproduce it, the version or commit, and whether it affects the hosted service, self-hosted instances or both. A proof of concept helps.

We will confirm we received it, keep you told of progress, and credit you in the advisory unless you ask us not to. Please give us a reasonable time to release a fix before you publish anything.

## Scope

In scope:

- The code in this repository: the API Worker, the web app, the project site, the shared packages and the scripts.
- The setup and self-hosting scripts and the guides they follow.
- How the product handles workspaces, roles, mailbox tokens, the vault, signed unsubscribe and tracking links, webhooks and MCP agents.

Out of scope:

- Instances run by other people. Report those to whoever runs them.
- Cloudflare, BuildBase, Google, Microsoft and other providers' own services. Report those to them.
- Reports from automated scanners without a demonstrated impact, missing headers with no exploit, and denial of service by volume.

## What not to do

- Do not access, change or delete data that is not yours, and stop as soon as you reach someone else's data.
- Do not send email to people who did not agree to it, or use the product to send spam while testing.
- Do not run denial-of-service or volume tests against any instance.
- Do not use social engineering or physical attacks against maintainers or users.

## Secrets

- A deployment has one secret set by hand: `MASTER_KEY` on the API Worker. Every other secret (BuildBase's client secret and API token, the webhook secret, mailbox tokens, provider keys) is kept in the instance's vault, encrypted under it ([docs/configuration.md](docs/configuration.md)).
- Secrets live only in Cloudflare and the vault. Never commit one, paste one into an issue, or include one in a log, screenshot or test snapshot. `.env` and `.dev.vars` files are ignored by Git and hold fake values only.
- If you find a secret committed to this repository, report it privately as above.
- If you think your own instance's `MASTER_KEY` or a provider key has leaked, rotate the provider keys in their consoles straight away. `MASTER_KEY` cannot simply change: it wraps the stored secrets and signs links already sent ([docs/deploy.md](docs/deploy.md)).

The last security review is in `docs/reviews/launch-review.md`.
