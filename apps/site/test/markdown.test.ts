import { describe, expect, it } from "vitest";
import {
  focusableScrollRegions,
  pageParts,
  rewriteLinks,
  screenshotsIn,
  withoutInternalIds,
} from "../src/lib/markdown.ts";
import { publishedFor } from "../src/lib/published-docs.ts";

describe("repository Markdown to site pages", () => {
  it("AC-F054-2 takes the title from the first heading and the description from the first paragraph", () => {
    const parts = pageParts(
      "# Self-hosting\n\nThis guide takes you from a **fresh** [account](x.md).\nIt is short.\n\n## Next\n",
      "fallback",
    );
    expect(parts.title).toBe("Self-hosting");
    expect(parts.description).toBe("This guide takes you from a fresh account. It is short.");
    expect(parts.body).not.toContain("# Self-hosting");
    expect(parts.body).toContain("## Next");
    expect(pageParts("No heading here.\n", "fallback").title).toBe("fallback");
  });

  it("AC-F054-2 points links between published docs at their pages, keeping anchors", () => {
    const source = "docs/self-hosting/README.md";
    expect(rewriteLinks("See [Google](google.md).", source)).toBe(
      "See [Google](/docs/self-hosting/google/).",
    );
    expect(rewriteLinks("[Domains](../DOMAINS.md#steps)", source)).toBe(
      "[Domains](/docs/domains/#steps)",
    );
    expect(rewriteLinks("[Guide](README.md)", "docs/self-hosting/upgrades.md")).toBe(
      "[Guide](/docs/self-hosting/)",
    );
  });

  it("AC-F054-2 leaves outside links, anchors, images and code alone", () => {
    const source = "docs/self-hosting/google.md";
    const text = [
      "[Console](https://console.cloud.google.com/) and [top](#top) ![logo](logo.png)",
      "```",
      "[not a link](google.md)",
      "```",
    ].join("\n");
    expect(rewriteLinks(text, source)).toBe(text);
  });

  it("AC-F054-2 turns links to unpublished files into plain text, legal drafts included (CR-095)", () => {
    expect(rewriteLinks("Read the [privacy draft](../legal/privacy-policy.md).", "docs/x.md")).toBe(
      "Read the privacy draft.",
    );
    expect(rewriteLinks("[plan](plan/TASKS.md)", "docs/DOMAINS.md")).toBe("plan");
    expect(publishedFor("docs/legal/README.md")).toBeUndefined();
  });
});

describe("rendered docs", () => {
  it("CL-UI-05 makes code blocks and tables focusable so they scroll from the keyboard", () => {
    expect(
      focusableScrollRegions('<pre class="x"><code>a</code></pre><table><tr></tr></table><p>t</p>'),
    ).toBe(
      '<pre tabindex="0" class="x"><code>a</code></pre><table tabindex="0"><tr></tr></table><p>t</p>',
    );
    expect(focusableScrollRegions('<pre tabindex="0">a</pre><prefix>')).toBe(
      '<pre tabindex="0">a</pre><prefix>',
    );
  });
});

describe("descriptions", () => {
  it("AC-F054-2 keeps underscores in names such as MASTER_KEY", () => {
    expect(
      pageParts("# T\n\nSet `MASTER_KEY` and **SESSION_CACHE_SECONDS**.\n", "t").description,
    ).toBe("Set MASTER_KEY and SESSION_CACHE_SECONDS.");
  });
});

describe("plan ids on the public site (CR-123, UI-14)", () => {
  it("drops the build plan's ids from prose, not from code", () => {
    expect(withoutInternalIds("- Domains cutover (T-075, F-051): attach your domain.")).toBe(
      "- Domains cutover: attach your domain.",
    );
    expect(withoutInternalIds("- CR-123: one address cannot be enrolled twice.")).toBe(
      "- one address cannot be enrolled twice.",
    );
    expect(withoutInternalIds("A review (CR-123; every finding is listed).")).toBe(
      "A review (every finding is listed).",
    );
    expect(
      withoutInternalIds(
        "Billing comes from BuildBase (decision D-012). Keys (AES-256-GCM, F-008).",
      ),
    ).toBe("Billing comes from BuildBase. Keys (AES-256-GCM).");
    expect(withoutInternalIds("Decision D-024: one secret.")).toBe("One secret.");
    expect(withoutInternalIds("Run `T-075` as is.\n```\nCR-1\n```")).toBe(
      "Run `T-075` as is.\n```\nCR-1\n```",
    );
  });

  it("CR-126 points app screenshots at the site's copy, and lists the ones a page shows", () => {
    const source = "docs/guide/getting-started.md";
    const text = "![Home](../screenshots/home/start-1280-light.png) ![logo](logo.png)";
    expect(rewriteLinks(text, source)).toBe(
      "![Home](/docs/screenshots/home/start-1280-light.png) ![logo](logo.png)",
    );
    expect(screenshotsIn(text, source)).toEqual(["docs/screenshots/home/start-1280-light.png"]);
  });
});
