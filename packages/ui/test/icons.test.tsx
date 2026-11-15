import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Icon, iconMeanings, type IconName } from "../src/icons/index.ts";

const root = join(import.meta.dirname, "..");

function designTable(): [string, string][] {
  const text = readFileSync(join(root, "../../design/system/components/Icons/README.md"), "utf8");
  return [...text.matchAll(/^\| ([^|]+?) \| `([a-z0-9-]+)` \|$/gm)].map((m) => [
    m[1] ?? "",
    m[2] ?? "",
  ]);
}

describe("icons", () => {
  it("exports exactly the design system's 38 meanings, one Lucide icon each", () => {
    const table = designTable();
    expect(table).toHaveLength(38);
    const ours = Object.values(iconMeanings).map(({ label, lucide }) => [label, lucide]);
    expect(ours).toEqual(table);
    expect(new Set(ours.map(([, lucide]) => lucide)).size).toBe(38);
  });

  it("pins lucide-react 1.64.0, the only icon set", () => {
    const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    expect(manifest.dependencies["lucide-react"]).toBe("1.64.0");
    expect(Object.keys(manifest.dependencies).filter((name) => /icon/.test(name))).toEqual([]);
  });

  it("draws 18px icons with a 1.75 stroke, decorative unless labelled", () => {
    const { container, getByRole } = render(
      <>
        <Icon name="inbox" />
        <Icon name="close" label="Close" />
      </>,
    );
    const svgs = container.querySelectorAll("svg");
    expect(svgs[0]?.getAttribute("width")).toBe("18");
    expect(svgs[0]?.getAttribute("stroke-width")).toBe("1.75");
    expect(svgs[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(getByRole("img", { name: "Close" })).toBeDefined();
    const names: IconName[] = ["review", "companies", "needsYou"];
    for (const name of names) expect(iconMeanings[name].component).toBeDefined();
  });
});
