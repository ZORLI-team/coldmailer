/**
 * Starter personas for outreach that sells nothing (CR-255), one or more
 * for each ready-made goal, in the shape of the others (`starters.ts`). For
 * a goal of its own a workspace or its agent writes the persona itself.
 */
import type { CollectionItem } from "../../platform/buildbase/index.ts";

const part = (values: string[], why: string | null = null) => ({ values, why });

const persona = (
  id: string,
  goal: string,
  name: string,
  description: string,
  content: Record<string, unknown>,
): CollectionItem => ({ id, data: { name, description, goal, content } });

export const GOAL_PERSONAS: readonly CollectionItem[] = [
  persona(
    "starter-partnerships-lead",
    "partner",
    "Partnerships lead",
    "Companies that serve customers like yours with something else, and who there looks after partners.",
    {
      titles: part(
        [
          "Head of Partnerships",
          "Partnerships Manager",
          "Partner Manager",
          "Head of Business Development",
          "Head of Alliances",
          "Founder",
        ],
        "In a small company partnerships are the founder's own work.",
      ),
      seniority: part(["founder", "vice_president", "head", "director", "manager"]),
      signals: part(
        ["Has a page about partners or integrations", "Announced a new partner lately"],
        "A company that partners already knows what it takes.",
      ),
      pains: part([
        "Their customers ask for something they do not offer",
        "They want to be worth more to the customers they have",
      ]),
      disqualifiers: part(["Sells the same thing as we do"]),
      research: {
        pages: ["Partners page", "Integrations page", "About page"],
        why: "They show who the partners are and who looks after them.",
      },
    },
  ),
  persona(
    "starter-article-author",
    "mention",
    "Author of an article",
    "Whoever wrote the exact article where you would belong. A name on the article is enough, no job title needed.",
    {
      titles: part([], "Who wrote the article matters, not what they are called."),
      seniority: part([]),
      untitled: true,
      signals: part(
        [
          "Has an article that lists or compares things like ours",
          "Updated the article within a year",
          "The article has a dead link or names something that is gone",
        ],
        "An article someone still looks after can be changed.",
      ),
      pains: part([
        "Readers find gaps in an article that is out of date",
        "Finding good sources and examples takes long",
      ]),
      disqualifiers: part(["Sells links or paid posts only", "The article names us already"]),
      research: {
        pages: ["Blog", "The article itself", "Author page"],
        why: "They name the author and what else they write.",
      },
    },
  ),
  persona(
    "starter-editor",
    "mention",
    "Editor or content lead",
    "Who decides what a blog, magazine or newsletter publishes and changes.",
    {
      titles: part(
        ["Editor", "Managing Editor", "Editor in Chief", "Head of Content", "Content Manager"],
        "They can change an article whoever wrote it.",
      ),
      seniority: part([]),
      signals: part(["Publishes every month", "Takes guest articles or suggestions"]),
      pains: part([
        "Older articles lose readers when nobody updates them",
        "They need sources and stories worth publishing",
      ]),
      disqualifiers: part(["Sells links or paid posts only"]),
      research: {
        pages: ["Blog", "Write for us page", "Team page"],
        why: "They show what is published, how, and who decides.",
      },
    },
  ),
  persona(
    "starter-creator",
    "collaborate",
    "Creator or community host",
    "People who make a podcast, newsletter, channel or event for an audience like yours.",
    {
      titles: part(
        ["Host", "Creator", "Founder", "Community Manager", "Producer", "Event Manager"],
        "Many work alone, so whoever makes it decides.",
      ),
      seniority: part([]),
      untitled: true,
      signals: part([
        "Made something with others before",
        "Published within the last two months",
        "Their audience asks about our topic",
      ]),
      pains: part(["They need new topics and guests", "Reaching people beyond their audience"]),
      disqualifiers: part(["Has published nothing for half a year"]),
      research: {
        pages: ["About page", "Episodes or issues", "Work with me page"],
        why: "They show what is made, for whom and with whom.",
      },
    },
  ),
  persona(
    "starter-affiliate",
    "affiliate",
    "Affiliate or reviewer",
    "People who recommend products like yours to an audience that trusts them.",
    {
      titles: part(
        ["Founder", "Owner", "Editor", "Affiliate Manager", "Partnerships Manager"],
        "On small sites one person writes the reviews and picks the programs.",
      ),
      seniority: part([]),
      untitled: true,
      signals: part([
        "Reviews or compares products like ours",
        "Says that its links are affiliate links",
        "Recommends something we work well with",
      ]),
      pains: part([
        "They need things worth recommending to their readers",
        "Programs they are in pay late or little",
      ]),
      disqualifiers: part(["Sends coupons only and writes nothing"]),
      research: {
        pages: ["Reviews", "Disclosure page", "About page"],
        why: "They show what is recommended and on what terms.",
      },
    },
  ),
];
