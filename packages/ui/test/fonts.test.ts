import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const fonts = join(root, "fonts");

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? cssFiles(join(dir, entry.name))
      : entry.name.endsWith(".css")
        ? [join(dir, entry.name)]
        : [],
  );
}

describe("fonts", () => {
  it.each(["HankenGrotesk-Variable.woff2", "Newsreader-Variable.woff2"])(
    "AC-F014-2 %s is a woff2 file bundled in the package",
    (file) => {
      const bytes = readFileSync(join(fonts, file));
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("wOF2");
    },
  );

  it("AC-F014-2 ships both SIL Open Font Licences beside the fonts", () => {
    for (const file of ["OFL-HankenGrotesk.txt", "OFL-Newsreader.txt"])
      expect(readFileSync(join(fonts, file), "utf8")).toContain("SIL OPEN FONT LICENSE");
  });

  it("AC-F014-2 @font-face loads only the package's own files, with font-display swap", () => {
    const css = readFileSync(join(root, "src/styles/fonts.css"), "utf8");
    const urls = [...css.matchAll(/url\("([^"]+)"\)/g)].map((match) => match[1]);
    expect(urls).toEqual([
      "../../fonts/HankenGrotesk-Variable.woff2",
      "../../fonts/Newsreader-Variable.woff2",
    ]);
    expect(css.match(/font-display: swap;/g)).toHaveLength(2);
    expect(readFileSync(join(root, "src/tokens/tokens.css"), "utf8")).toContain(
      '--font-sans: "Hanken Grotesk"',
    );
  });

  it("AC-F014-2 no stylesheet in the package loads anything from another host", () => {
    for (const file of cssFiles(join(root, "src"))) {
      const css = readFileSync(file, "utf8");
      expect(css, file).not.toMatch(/url\(\s*["']?(https?:)?\/\//);
      expect(css, file).not.toMatch(/@import\s+(url\()?["']?(https?:)?\/\//);
    }
  });
});
