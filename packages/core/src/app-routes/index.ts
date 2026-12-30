/**
 * `@ce/core/app-routes`: the address of every screen in the app, once
 * (CR-207). The app links with them, and the API uses the same ones in
 * notifications and in what it answers agents. `$id` is the item's id, as
 * the app's router writes it. A test in the app checks that each has a screen.
 */
export const APP_ROUTES = Object.freeze({
  home: "/",
  section: "/$section",
  signIn: "/sign-in",
  setup: "/setup",
  inbox: "/inbox",
  review: "/review",
  tasks: "/tasks",
  schedule: "/schedule",
  results: "/results",
  resultsThreads: "/results/threads",
  people: "/people",
  companies: "/companies",
  company: "/companies/$id",
  findCompanies: "/companies/find",
  importCompanies: "/companies/import",
  rejectedCompanies: "/companies/rejected",
  campaigns: "/campaigns",
  campaign: "/campaigns/$id",
  newCampaign: "/campaigns/new",
  doNotContact: "/campaigns/do-not-contact",
  sequences: "/sequences",
  sequence: "/sequences/$id",
  newSequence: "/sequences/new",
  offers: "/offers",
  offer: "/offers/$id",
  newOffer: "/offers/new",
  personas: "/personas",
  persona: "/personas/$id",
  newPersona: "/personas/new",
  mailboxes: "/mailboxes",
  connectMailbox: "/mailboxes/connect",
  domains: "/mailboxes/domains",
  settings: "/settings",
  attributes: "/settings/attributes",
  autoApproval: "/settings/auto-approval",
  booking: "/settings/booking",
  connectAgent: "/settings/connect-agent",
  contactFinding: "/settings/contact-finding",
  deployment: "/settings/deployment",
  developers: "/settings/developers",
  events: "/settings/events",
  goals: "/settings/goals",
  goal: "/settings/goals/$id",
  newGoal: "/settings/goals/new",
  providerApps: "/settings/provider-apps",
  trackingDomains: "/settings/tracking-domains",
  taskRules: "/settings/task-rules",
  taskRule: "/settings/task-rules/$id",
  newTaskRule: "/settings/task-rules/new",
  taskTypes: "/settings/task-types",
  taskType: "/settings/task-types/$id",
  newTaskType: "/settings/task-types/new",
} as const);

export type AppRoute = (typeof APP_ROUTES)[keyof typeof APP_ROUTES];

const ID = "$id";

/** The address of one item's screen: `/campaigns/cmp_...`. */
export function routeOf(route: AppRoute, id: string): string {
  return route.replace(ID, id);
}
