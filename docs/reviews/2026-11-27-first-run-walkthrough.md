# First-run walkthrough, 2026-11-27 (CR-126)

The owner asked: "Check for the real flow. Our user will go through each step. When they first sign up, we will guide them. Then how they can connect the MCP along the way. We should have a proper step-by-step guide for the user, or guided things. Think like the real user."

## How it was walked

In Chromium with Playwright, against the e2e stack (`apps/app/e2e/stack.ts`: the real API and App Workers under `wrangler dev`, a fresh local D1 and the fake BuildBase), a fresh instance and workspace. The walk is `apps/app/e2e/first-run-walk.ts` (run from `apps/app`: `node e2e/first-run-walk.ts`). It saves a screenshot of every step at 375 and 1280 px to `docs/screenshots/walkthrough/`, named by person and step:

- `a01` to `a21`: **the first admin.** First-run setup (welcome, BuildBase, webhook, the optional AI agents step, the finished page), sign-in, Home, then each Home step's screen in order (mailbox, provider apps and adding one, sending domain, offer, persona, sequence, companies, review, campaign, inbox), Connect an agent, and, with the demo seeded, Home part way, the persona, Review, campaigns and the inbox.
- `b01` to `b04`: **an invited member** (the demo's reviewer in the team workspace) signing in for the first time: sign-in, Home, Review and Connect an agent.
- `c01`: **someone signed in with no workspace yet**, as the first person in a new BuildBase organisation is.

Outside the app, nothing real was reached: Google Cloud, Microsoft Entra, the BuildBase console and DNS hosts were judged from what the app tells the person to do there. The screenshots are after the fixes below; the findings describe what a person saw before them.

## What a person sees, step by step

**Setup (instance admin).** Clear: six numbered steps with time ("about 15 minutes"), what to have open in other tabs, and each value to paste in the BuildBase console with **Copy** and a **Stuck?** section. The AI agents step is optional and easy to skip; once skipped, the only way back is the finished page's **Connect AI agents** card or Settings, Deployment. The finished page's **Set up your workspace** goes to Home.

**Home, fresh.** One next step with its button and the agent prompt, and a seven-step checklist. Before the fixes, a step said what it is in one line but not why it matters, how long it takes or what to have ready, so a person could not plan (the domain step alone can take an hour of waiting for DNS). Calibration, the step that decides whether research picks the right companies, was missing from the checklist: the path jumped from importing companies to launching.

**Connect a mailbox.** Google and Microsoft are greyed out until an admin adds a provider app; the screen says so and links **Open provider apps**. Home said nothing about it, so the first admin learned it only on arrival. The provider app sheet showed the redirect URI to register in Google Cloud or Microsoft Entra in a read-only field without **Copy** and without a link to the step-by-step guide, the one place the person must carry a value out of the app.

**Sending domain.** Good: each missing record with its host, value, **Copy value** and **Check now**. Only the value has Copy, not the host name.

**Offer, persona, sequence, companies.** Each screen explains itself and offers templates or a draft from the product page. Jargon remains in places a beginner meets early: "slots", "fit score to qualify", "value props".

**Review, campaign, inbox.** Empty states say what fills them and link the step before. After launch, Home said "Your workspace is ready to send" with **Open the inbox** and **Open Review** but not what happens next (research fills Review, replies come with drafts), so there was no "you're set up" moment.

**Connecting an agent.** The agent card sits in Home's help column (behind **Help** on a phone) and **Connect an agent** in the navigation has the MCP address with Copy and the steps for Claude, ChatGPT, Cursor and others: easy once agent sign-in is set up. But after a skipped setup step, Home's card said "Not ready. An instance admin finishes it on Settings: deployment." to the instance admin themself, with no link, and the next-step card offered "Or ask your agent" to people who had no agent and no hint how to get one.

**Invited member.** A reviewer was told "Welcome. Connect your mailbox to start" with a **Connect a mailbox** button their role cannot use: a dead end on their first screen.

**No workspace yet.** Signed in to an organisation with no workspace of theirs, Home showed its loading placeholder for ever. Nothing said to create a workspace or where.

## Findings

| # | Step | Issue | Severity | Fix |
| --- | --- | --- | --- | --- |
| 1 | First workspace | Signed in with no workspace, Home loads for ever: no way forward. | High | Fixed: Home says **Create your first workspace**, where the workspace menu is, and what happens next. |
| 2 | Invited member | A reviewer is told to connect a mailbox their role cannot connect. | High | Fixed: Home shows the mailbox step only to a role that may connect one; others are told they are set up, with Review and the inbox. |
| 3 | Every Home step | No why, no time, nothing to have ready: a person cannot plan or gather what they need. | High | Fixed: the next step says **Why**, **Takes** and **Have ready**; every open step in the checklist shows its time. |
| 4 | Calibrate and research | Not on Home: the guided path skips the step that checks the persona picks the right companies. | High | Fixed: **Calibrate your persona** is step 7 of 8, worked out from the first persona's calibration, with its button to the persona and its agent prompt. |
| 5 | Agent sign-in | The instance admin is told an instance admin must finish agent sign-in, with no link. | Medium | Fixed: the instance admin gets **Set up agent sign-in** to Settings, Deployment, AI agents; others are told to ask. |
| 6 | Connect an agent | "Or ask your agent" with no way to get one at that moment; on a phone the agent is behind Help. | Medium | Fixed: the next-step card offers **Connect your agent** ("about 2 minutes") right under the prompt. |
| 7 | Provider apps (leave the app: Google Cloud, Entra) | Redirect URI without Copy, and no link to the console steps from the sheet. | Medium | Fixed: **Copy** beside it and **Step by step in Google Cloud** (or Microsoft Entra) beside that. |
| 8 | Connect a mailbox | Home does not say Google and Microsoft need a provider app first. | Medium | Fixed: the step's **Have ready** says so, and where. |
| 9 | All steps done | No "you're set up" moment: nothing about what happens after a launch. | Medium | Fixed: **You're set up** with what happens from here (Review, inbox, Results) and **Open Results**. |
| 10 | Reopen the guide | No step-by-step guide to come back to, and nothing on working with an agent. | Medium | Fixed: `docs/guide/getting-started.md` and `docs/guide/working-with-your-agent.md`, on the site under **Using the app** and linked from Home's **Guides** (help column, and Help on a phone). Home's checklist can be unfolded again once done. |
| 11 | Sending domain | Only the record's value has Copy, not its host name. | Low | Fixed (CR-129): **Copy host** beside **Copy value**. |
| 12 | Offer, persona, sequence | Jargon a beginner meets early: "slots", "fit score to qualify", "value props". | Low | Fixed (CR-129): fill-ins, how well a company matches, and benefits, in the app and the guide. |
| 13 | Setup, AI agents step | Once skipped, it is reached only from the finished page or Settings. | Low | Mitigated by 5: Home's card takes the instance admin there. |
| 14 | Sending domain | "Back to connect a mailbox" shows even when the person came from Home. | Low | Fixed (CR-129): **All mailboxes and domains**, wherever the person came from. |
| 15 | Review and the inbox | Not steps on Home; they are daily work, not set-up. | Low | By design: they are the "you're set up" moment's next steps and the guide's steps 11 and 12. |

## Checks

App unit tests, typecheck, lint and budget; the Home and provider-app e2e suites; the site's tests and build. The walk itself is `node e2e/first-run-walk.ts`.
