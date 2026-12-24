# Site signals that users define

24 December 2026 · CR-180 · **approved by the owner on 24 December 2026 and built as proposed.** The rules as built are in docs/REFERENCE.md. This is the proposal, read from the code at `main` (`a83ede4`).

## The problem

A site signal (CR-141) is a fact a company's own website shows, such as online booking. The catalog holds 14, fixed in code (`packages/core/src/site-signals/catalog.ts`): ad tags, booking, chat, a job board and site builders. They suit some products and say nothing about the buyers of most others.

| Product being sold | Useful signal | In the catalog |
| --- | --- | --- |
| A tool for developers | The site names a framework, or links to a public code host | No |
| Software for dentists | The site offers implants, or links to a rival's patient portal | No |
| A service for online shops | The site runs on Shopify | Yes |

Adding each product's signals to the catalog would put one user's market into everyone's code. Users should enter them as data instead.

## What a user would do

1. On a persona, under **Site signals**, choose **Add your own signal**.
2. Name it ("Offers implants"), then list what to look for: words on the page, or addresses the page links to or loads from.
3. Try it on companies already researched, and see which match, with the exact text found.
4. Save it, and mark it Required, Ruled out or Boost, as for a built-in signal.

## Proposed rules

| Question | Proposal | Why |
| --- | --- | --- |
| Where does a signal live? | In the workspace, for any persona to use | Two personas for one product often share signals |
| What can it look for? | **Words:** whole words or phrases in the page's visible text, in any case. **Address:** a domain the page links to or loads from. Any one match counts | Covers the cases above. No patterns (regular expressions): they are hard to write, and a bad one can stall a run |
| Which pages? | The pages research already stores, at most RESEARCH_MAX_PAGES. No new request and no model call | Same cost as today |
| Can a first email mention it? | Off until the user turns it on for that signal. Then the matched text is cited as evidence, like any claim | A word can appear for the wrong reason, such as "we don't offer implants" |
| What if it isn't found? | It may filter or rule out a company. It is never claimed in an email | Same as CR-141 |
| What about companies researched before the signal existed? | They count as "not checked", never as "not found", so no rule turns them away. **Check stored pages** reads the copies still kept (PAGE_CACHE_DAYS); the others wait for their next research | An unchecked company must not be rejected |
| What if a signal is edited? | A change to what it looks for makes a new version. Earlier observations keep the version they were made with, and companies become "not checked" for the new one | Results stay explainable |
| What if it is deleted? | It is archived. A persona in use must drop it first | Stored history keeps its name |

## What would change

- **Database:** a workspace-scoped table of signals, each with its current version, and a version on `site_signals`. One appended migration.
- **Core:** detection takes the catalog plus the workspace's own signals. Built-in codes and results stay the same. Own signals use a generated id that cannot clash with a built-in code.
- **API:** list, create, edit, archive and try a signal. Persona rules and the company filters accept built-in codes and the workspace's own ids. An id from another workspace is refused.
- **Agents:** one tool to manage own signals. All 120 places under MCP_TOOLS_MAX are taken (this first said 119, a miscount), so the two offer-answer tools became one, `manage_offer_answers`.
- **Screens:** the persona's Site signals part, the Companies filters and a company's signals.
- **Prompts:** a signal's name and matched text reach the first-email prompt as quoted, untrusted data.
- **New constants (proposed values):** 20 own signals per workspace, 10 things to look for in each, 2 to 80 characters each.
- **Unchanged:** permissions (those of personas), outside services, dependencies and research cost.

## Checks before it is done

- The same tests run for two unlike products, a developer tool and software for dentists, with synthetic pages. No real product is named.
- Whole words only: "implant" does not match "implantation". Text in scripts and styles is not visible text.
- One workspace never sees or uses another's signals.
- A company not checked for a signal is never turned away by it.
- Erasing a person also erases own-signal quotes that name them, as for built-in signals.
- Personas saved before this work keep their rules and scores.

## Order of work

1. Definitions, detection, storage and API, with tests.
2. The persona editor, with **Try it**, then the filters and the company page.
3. The agent tool, **Check stored pages**, and use in first emails.

Each part can be merged alone.

## The owner's decisions

1. **Build it?** Yes.
2. **Shared by the workspace, or kept inside one persona?** Shared.
3. **May first emails mention an own signal?** Only when the user turns it on for that signal.

## Not included

Finding companies, checking that a mailbox exists, reading more pages, and letting a model judge a signal.
