// @ts-check
import { describe, expect, it } from "vitest";
import { lintWithRealConfig, lintWithRules } from "./helpers.js";

const RULE = { "ce/import-boundaries": /** @type {const} */ ("error") };

/**
 * @param {string} rel
 * @param {string} code
 * @returns {Promise<string[]>} Message ids reported by the boundary rule.
 */
async function boundaryErrors(rel, code) {
  const messages = await lintWithRules(rel, code, RULE);
  return messages.map((message) => message.messageId ?? message.message);
}

// The allowed edges, written out from docs/ARCHITECTURE.md independently of eslint/graph.js.
const ALLOWED = [
  ["apps/app/src/main.tsx", 'import { Button } from "@ce/ui";'],
  ["apps/app/src/main.tsx", 'import { useThreads } from "@ce/client";'],
  ["apps/app/src/main.tsx", 'import type { Thread } from "@ce/core";'],
  ["apps/app/src/main.tsx", 'import { type Thread } from "@ce/core/events";'],
  ["apps/app/src/main.tsx", 'import { INBOX_PAGE_SIZE } from "@ce/core/constants";'],
  ["apps/app/src/main.tsx", 'import { BuildBaseProvider } from "@buildbase/sdk/react";'],
  ["apps/api/src/index.ts", 'import { newId } from "@ce/core/ids";'],
  ["apps/api/src/index.ts", 'import { createDb } from "@ce/db";'],
  ["apps/api/src/index.ts", 'import { registry } from "@ce/adapters";'],
  [
    "apps/api/src/platform/buildbase/client.ts",
    'import { createServerClient } from "@buildbase/sdk/server";',
  ],
  [
    "apps/api/src/platform/buildbase/mcp.ts",
    'import { createMcpHandler } from "@buildbase/sdk/mcp";',
  ],
  [
    "apps/api/src/platform/buildbase/session.ts",
    'import { BuildBase, AuthApi } from "@buildbase/sdk";',
  ],
  [
    "apps/api/src/platform/buildbase/webhook-signature.ts",
    'import { verifyWebhookSignature } from "@buildbase/sdk";',
  ],
  ["apps/app/src/main.tsx", 'import { BuildBase } from "@buildbase/sdk";'],
  ["apps/site/src/pages/index.ts", 'import { tokens } from "@ce/ui";'],
  ["apps/site/src/pages/index.ts", 'import { BRAND } from "@ce/brand";'],
  ["apps/app/src/main.tsx", 'import { BRAND } from "@ce/brand";'],
  ["apps/api/src/index.ts", 'import { BRAND } from "@ce/brand";'],
  ["apps/api/src/index.ts", 'import { colorValues } from "@ce/ui/token-values";'],
  ["packages/ui/src/index.ts", 'import { BRAND } from "@ce/brand";'],
  ["packages/adapters/src/index.ts", 'import { BRAND } from "@ce/brand";'],
  ["scripts/setup-cloudflare/run.mjs", 'import { DEFAULT_RESOURCE_PREFIX } from "@ce/brand";'],
  ["packages/db/src/index.ts", 'import { AppError } from "@ce/core";'],
  ["packages/db/src/client.ts", 'import { drizzle } from "drizzle-orm/d1";'],
  ["packages/adapters/src/index.ts", 'import { AppError } from "@ce/core";'],
  ["packages/adapters/src/mail/gmail/client.ts", 'import { gmail } from "googleapis";'],
  ["packages/ui/src/icons/index.ts", 'import { Inbox } from "lucide-react";'],
  ["packages/client/src/index.ts", 'import type { Thread } from "@ce/core";'],
  ["packages/testing/src/seed/index.ts", 'import { createDb } from "@ce/db";'],
  ["apps/api/src/http/app.test.ts", 'import { fakeBuildBase } from "@ce/testing";'],
  ["packages/adapters/src/mail/contract/suite.test.ts", 'import { fakeGmail } from "@ce/testing";'],
  ["scripts/seed-demo.mjs", 'import { seed } from "@ce/testing";'],
  ["apps/api/src/http/app.ts", 'import { routes } from "./routes/index.ts";'],
  ["packages/core/src/index.ts", 'import { z } from "zod"; import { readFile } from "node:fs";'],
];

const FORBIDDEN = [
  [
    "app imports the data layer",
    "apps/app/src/main.tsx",
    'import { createDb } from "@ce/db";',
    "forbiddenEdge",
  ],
  [
    "app imports adapters",
    "apps/app/src/main.tsx",
    'import { registry } from "@ce/adapters";',
    "forbiddenEdge",
  ],
  [
    "app imports core values",
    "apps/app/src/main.tsx",
    'import { newId } from "@ce/core/ids";',
    "typesOnly",
  ],
  [
    "client imports core values",
    "packages/client/src/index.ts",
    'import { AppError } from "@ce/core";',
    "typesOnly",
  ],
  [
    "client imports core constants",
    "packages/client/src/index.ts",
    'import { INBOX_PAGE_SIZE } from "@ce/core/constants";',
    "typesOnly",
  ],
  ["api imports ui", "apps/api/src/index.ts", 'import { Button } from "@ce/ui";', "typesOnly"],
  [
    "api imports ui tokens with their React helpers",
    "apps/api/src/index.ts",
    'import { applyTheme } from "@ce/ui/tokens";',
    "typesOnly",
  ],
  [
    "brand imports anything internal",
    "packages/brand/src/index.ts",
    'import { Button } from "@ce/ui";',
    "forbiddenEdge",
  ],
  [
    "api imports the client",
    "apps/api/src/index.ts",
    'import { api } from "@ce/client";',
    "forbiddenEdge",
  ],
  [
    "site imports core",
    "apps/site/src/pages/index.ts",
    'import { newId } from "@ce/core";',
    "forbiddenEdge",
  ],
  [
    "core imports anything internal",
    "packages/core/src/index.ts",
    'import { createDb } from "@ce/db";',
    "forbiddenEdge",
  ],
  [
    "db imports adapters",
    "packages/db/src/index.ts",
    'import { registry } from "@ce/adapters";',
    "forbiddenEdge",
  ],
  [
    "adapters import db",
    "packages/adapters/src/index.ts",
    'import { createDb } from "@ce/db";',
    "forbiddenEdge",
  ],
  [
    "ui imports core",
    "packages/ui/src/index.ts",
    'import type { Thread } from "@ce/core";',
    "forbiddenEdge",
  ],
  [
    "testing imports adapters",
    "packages/testing/src/index.ts",
    'import { registry } from "@ce/adapters";',
    "forbiddenEdge",
  ],
  [
    "a package imports an app",
    "packages/testing/src/index.ts",
    'import { app } from "@ce/api";',
    "appImport",
  ],
  [
    "a script imports an app",
    "scripts/seed-demo.mjs",
    'import { app } from "@ce/app";',
    "appImport",
  ],
  [
    "one app imports another",
    "apps/app/src/main.tsx",
    'import type { AppType } from "@ce/api";',
    "appImport",
  ],
  [
    "a relative path reaches into an app",
    "packages/testing/src/index.ts",
    'import { app } from "../../../apps/api/src/index.ts";',
    "appImport",
  ],
  [
    "a relative path crosses packages",
    "apps/api/src/index.ts",
    'import { newId } from "../../../packages/core/src/ids/index.ts";',
    "crossPackagePath",
  ],
  [
    "a deep import skips exports",
    "apps/api/src/index.ts",
    'import { newId } from "@ce/core/src/ids";',
    "deepImport",
  ],
  [
    "shipped code imports the fakes",
    "apps/api/src/index.ts",
    'import { fakeBuildBase } from "@ce/testing";',
    "devOnly",
  ],
  [
    "an unknown package",
    "apps/api/src/index.ts",
    'import { x } from "@ce/nope";',
    "unknownPackage",
  ],
  [
    "a provider SDK outside adapters",
    "apps/api/src/features/send/index.ts",
    'import { gmail } from "googleapis";',
    "restricted",
  ],
  [
    "a model SDK outside adapters",
    "apps/api/src/features/triage/index.ts",
    'import OpenAI from "openai";',
    "restricted",
  ],
  [
    "raw Drizzle outside db",
    "apps/api/src/features/inbox/index.ts",
    'import { drizzle } from "drizzle-orm/d1";',
    "restricted",
  ],
  [
    "the server SDK outside the facade",
    "apps/api/src/http/app.ts",
    'import { createServerClient } from "@buildbase/sdk/server";',
    "restricted",
  ],
  [
    "the root SDK entry outside the facade",
    "apps/api/src/http/app.ts",
    'import { BuildBase } from "@buildbase/sdk";',
    "restricted",
  ],
  [
    "the root SDK entry in the spike",
    "apps/api/src/spike/sdk.ts",
    'import { BuildBase } from "@buildbase/sdk";',
    "restricted",
  ],
  [
    "the React SDK in the facade",
    "apps/api/src/platform/buildbase/session.ts",
    'import { BuildBaseProvider } from "@buildbase/sdk/react";',
    "restricted",
  ],
  [
    "the React SDK in the API",
    "apps/api/src/http/app.ts",
    'import { BuildBaseProvider } from "@buildbase/sdk/react";',
    "restricted",
  ],
  [
    "the server SDK in the app",
    "apps/app/src/main.tsx",
    'import { createServerClient } from "@buildbase/sdk/server";',
    "restricted",
  ],
  [
    "lucide outside @ce/ui",
    "apps/app/src/main.tsx",
    'import { Inbox } from "lucide-react";',
    "restricted",
  ],
  ["axios anywhere", "packages/adapters/src/index.ts", 'import axios from "axios";', "restricted"],
  [
    "an error tracker",
    "apps/app/src/main.tsx",
    'import * as Sentry from "@sentry/react";',
    "restricted",
  ],
  ["a re-export", "apps/app/src/main.tsx", 'export { createDb } from "@ce/db";', "forbiddenEdge"],
  ["export star", "apps/app/src/main.tsx", 'export * from "@ce/adapters";', "forbiddenEdge"],
  [
    "a dynamic import",
    "apps/app/src/main.tsx",
    'const db = await import("@ce/db");',
    "forbiddenEdge",
  ],
  ["a require call", "apps/app/src/legacy.js", 'const db = require("@ce/db");', "forbiddenEdge"],
];

describe("import boundaries", () => {
  it.each(ALLOWED)("AC-F001-2 allows %s: %s", async (rel, code) => {
    expect(await boundaryErrors(rel, code)).toEqual([]);
  });

  it.each(FORBIDDEN)("AC-F001-2 fails when %s", async (_label, rel, code, messageId) => {
    expect(await boundaryErrors(rel, code)).toEqual([messageId]);
  });

  it("AC-F001-2 pnpm lint's real configuration fails on a forbidden edge", async () => {
    const messages = await lintWithRealConfig(
      "apps/app/src/boundary-check.js",
      'import { createDb } from "@ce/db";\nexport { createDb };\n',
    );
    expect(messages.map((message) => message.ruleId)).toContain("ce/import-boundaries");
    expect(messages.find((message) => message.ruleId === "ce/import-boundaries")?.severity).toBe(2);
  });

  it("AC-F001-2 pnpm lint's real configuration passes an allowed edge", async () => {
    const messages = await lintWithRealConfig(
      "apps/api/src/boundary-check.js",
      'import { createDb } from "@ce/db";\nexport { createDb };\n',
    );
    expect(messages.filter((message) => message.ruleId === "ce/import-boundaries")).toEqual([]);
  });
});
