# From the first visit to a running campaign, 2026-12-22 (CR-150)

The owner asked for a review of the flow and design from the first visit to a fully running campaign, as an interface designer, a frontend engineer, an architect, someone relying on assistive technology, and an agent over MCP: what should be easier to understand, show better detail where it is needed, and stop sending people into deep menus.

## How it was reviewed

In Chromium with Playwright against the e2e stack (`apps/app/e2e/stack.ts`: the real API and App Workers under `wrangler dev`, a fresh local D1 and the fake BuildBase). `apps/app/e2e/first-run-walk.ts` walked first-run setup, sign-in, every Home step and an invited member's first visit; the demo workspace, which has a running campaign, was then opened screen by screen at 375 and 1280 px, in light and dark, with axe on each. The agent's side was reviewed by reading the MCP tools and counting the calls needed for a first useful answer. Outside services were not reached.

## Fixed with this review

| Finding | Now |
| --- | --- |
| Home said "Nothing is sent until you launch" while a campaign was sending. | It says a campaign is running and how many steps are left. |
| Nothing outside the Inbox and Review said that work waited there. | Home's **Now** panel, and counts on both in the navigation, worded for screen readers ("4 to answer"). |
| A running campaign showed no numbers; they were in Results, behind a filter. | **How it is doing** on the campaign, and Sent and Replies in the campaign list. |
| A running campaign with a failed check was told to "Fix these before it can launch or resume". | "It is running, but something needs fixing". |
| Home asked for a sending domain that was already added but failing. | It says the domain fails its checks and opens the records to fix, with a matching agent prompt. |
| **Calibrate** opened the top of a persona page about 5,200 px tall, with calibration near its end. | It lands on the calibration panel, and focus goes there too. |
| "Fix it" was repeated for different problems. | Each link says what it does: "Reconnect it", "See the records to fix". |
| Someone with no workspace got instructions for finding a menu. | A button opens that menu. |
| The sign-in page did not say what the product is, or whether a new person was in the right place. | One sentence on each. |
| Settings marked Overview as current along with the open page. | Only the open page. |
| axe: empty column headers on Mailboxes and Sending domains, an unnamed second side landmark on a campaign, no level one heading after launching from the wizard. Tracking switches had no visible labels. | Fixed. |
| An agent needed about eight calls to say where a workspace stands. | One: `get_outreach_status`. |

## Proposed, not built

These change how people move through the app. The owner chose 1 to 5 on 2026-12-22, built in stages: the guided setup (2 and 3) first, then the navigation (1), then the tabs (4 and 5). 6 to 8 are not chosen yet.

1. **Navigation in groups**: daily work first (Home, Inbox, Review, Campaigns, Results), then who you write to, then what a campaign is made of, then sending. Built (CR-152).
2. **One guided setup**: each step ends with "Next: …" instead of a return to Home to find the next one. Built (CR-151).
3. **Quick start from a website address**: read the site once and draft the offer, persona and sequence together for the person to correct. Built (CR-151).
4. **Persona page**: calibration and research first, the definition in tabs. Built (CR-153).
5. **Campaign page**: progress and settings as tabs. Built (CR-153).
6. **Settings overview**: a short list to search instead of a long page of "Open" buttons.
7. **Share a mailbox from its own screen**: today sharing is offered only while connecting it.
8. **Home's help column**: one agent card, shown only when agent sign-in is ready, and finished steps folded on a phone.
