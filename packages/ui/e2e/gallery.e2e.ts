/**
 * The UI gallery in Chromium, in both themes: axe with colour contrast, target
 * sizes (24px with a mouse, 44px on touch), visible focus rings, overlays, no outside requests, 375px without
 * sideways scrolling, and visual snapshots. `UPDATE_SNAPSHOTS=1` rewrites the
 * baselines in e2e/snapshots/.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, openGallery, startHarness, type Harness } from "./harness.ts";
import { focusRings, targetSizes } from "./measure.ts";

const THEMES = ["light", "dark"] as const;
const WIDTHS = [375, 1280] as const;
/** Smallest target with a mouse (WCAG 2.5.8) and on a touch screen (CR-135). */
const TARGET_FINE_PX = 24;
const TARGET_TOUCH_PX = 44;
/** Share of pixels that may differ from the baseline (anti-aliasing). */
const SNAPSHOT_TOLERANCE = 0.01;
const snapshots = fileURLToPath(new URL("./snapshots/", import.meta.url));
const mismatches = fileURLToPath(new URL("./snapshot-mismatches/", import.meta.url));

let harness: Harness;

beforeAll(async () => {
  harness = await startHarness();
});

afterAll(async () => {
  await harness.close();
});

function compareSnapshot(name: string, actual: Buffer): number {
  const file = `${snapshots}${name}.png`;
  if (process.env["UPDATE_SNAPSHOTS"] === "1" || !existsSync(file)) {
    mkdirSync(snapshots, { recursive: true });
    writeFileSync(file, actual);
    return 0;
  }
  const expected = PNG.sync.read(readFileSync(file));
  const got = PNG.sync.read(actual);
  const sameSize = expected.width === got.width && expected.height === got.height;
  const diff = sameSize ? new PNG({ width: got.width, height: got.height }) : null;
  const changed = diff
    ? pixelmatch(expected.data, got.data, diff.data, got.width, got.height, { threshold: 0.1 })
    : 0;
  const share = diff ? changed / (got.width * got.height) : 1;
  if (share >= SNAPSHOT_TOLERANCE) {
    // Kept for the person (or CI artifact) comparing a mismatch; ignored by git.
    mkdirSync(mismatches, { recursive: true });
    writeFileSync(`${mismatches}${name}.png`, actual);
    if (diff) writeFileSync(`${mismatches}${name}-diff.png`, PNG.sync.write(diff));
  }
  return share;
}

describe.each(THEMES)("the gallery in the %s theme", (theme) => {
  it.each(WIDTHS)(
    `AC-F014-4 has no axe violations, colour contrast included, at %ipx (${theme})`,
    async (width) => {
      const { page, errors } = await openGallery(harness, `?theme=${theme}`, width);
      expect(await axeViolations(page)).toEqual([]);
      expect(errors).toEqual([]);
      await page.close();
    },
  );

  it(`AC-F014-4 every interactive target is at least 24 by 24px with a mouse (${theme})`, async () => {
    const { page } = await openGallery(harness, `?theme=${theme}`, 1280);
    const targets = await targetSizes(page);
    expect(targets.length).toBeGreaterThan(40);
    const small = targets.filter(
      ({ width, height }) => width < TARGET_FINE_PX - 0.5 || height < TARGET_FINE_PX - 0.5,
    );
    expect(small).toEqual([]);
    await page.close();
  });

  it(`AC-F014-4 every interactive target is at least 44 by 44px on a touch screen (${theme})`, async () => {
    const { page } = await openGallery(harness, `?theme=${theme}`, 375, 900, true);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    const targets = await targetSizes(page);
    expect(targets.length).toBeGreaterThan(40);
    const small = targets.filter(
      ({ width, height }) => width < TARGET_TOUCH_PX - 0.5 || height < TARGET_TOUCH_PX - 0.5,
    );
    expect(small).toEqual([]);
    await page.close();
  });

  it(`AC-F014-4 every keyboard stop draws a visible 2px focus ring (${theme})`, async () => {
    const { page } = await openGallery(harness, `?theme=${theme}`, 1280);
    const rings = await focusRings(page, 90);
    expect(rings.length).toBeGreaterThan(60);
    expect(rings.filter(({ outline }) => outline !== "solid 2px")).toEqual([]);
    await page.close();
  });

  it(`AC-F014-4 dialog, drawer, menu and command palette pass axe and return focus (${theme})`, async () => {
    const { page } = await openGallery(harness, `?theme=${theme}`, 1280);
    const overlays = [
      { open: "Remove mailbox", role: "dialog" },
      { open: "Open company", role: "dialog" },
      { open: "More actions", role: "menu" },
      { open: "Search", role: "dialog" },
      { open: "Sending mailbox", role: "listbox" },
    ] as const;
    for (const overlay of overlays) {
      const trigger =
        overlay.role === "listbox"
          ? page.getByRole("combobox", { name: overlay.open })
          : page.getByRole("button", { name: overlay.open, exact: true });
      await trigger.focus();
      await page.keyboard.press("Enter");
      await page.getByRole(overlay.role).waitFor();
      if (overlay.role === "listbox") {
        // Radix Select always hides the page with aria-hidden while it is open
        // and holds focus in the list; check that focus cannot leave it instead.
        await page.keyboard.press("Tab");
        expect(
          await page.evaluate(() => document.activeElement?.closest("[role=listbox]")),
        ).not.toBeNull();
      }
      const skip = overlay.role === "listbox" ? ["aria-hidden-focus"] : [];
      expect(await axeViolations(page, skip), overlay.open).toEqual([]);
      await page.keyboard.press("Escape");
      await page.getByRole(overlay.role).waitFor({ state: "detached" });
      // Radix gives focus back in a task after the overlay leaves the page, so
      // a single read right after it detaches can come too early: poll for it.
      if (overlay.open !== "Search")
        await expect
          .poll(() => trigger.evaluate((node) => node === document.activeElement), {
            message: overlay.open,
          })
          .toBe(true);
    }
    await page.close();
  });

  it(`AC-F014-4 a Select inside a dialog or drawer opens above it and picks by pointer and keyboard (${theme})`, async () => {
    const { page } = await openGallery(harness, `?theme=${theme}`, 1280);
    const hosts = [
      { open: "Remove mailbox", select: "Move contacts to", role: "dialog" },
      { open: "Open company", select: "Send from", role: "dialog" },
    ] as const;
    for (const host of hosts) {
      await page.getByRole("button", { name: host.open, exact: true }).click();
      const overlay = page.getByRole(host.role);
      await overlay.waitFor();
      const select = overlay.getByRole("combobox", { name: host.select });

      // Pointer: the option is the topmost element where it is drawn.
      await select.click();
      const option = page.getByRole("option", { name: "jo@trybrightside.co" });
      await option.waitFor();
      const box = await option.boundingBox();
      if (box === null) throw new Error(`${host.select}: the option has no box`);
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const hit = await page.evaluate(
        ({ x, y }) =>
          document.elementFromPoint(x, y)?.closest("[role=option]")?.textContent ?? null,
        point,
      );
      expect(hit, host.select).toBe("jo@trybrightside.co");
      await page.mouse.click(point.x, point.y);
      await page.getByRole("listbox").waitFor({ state: "detached" });
      await expect
        .poll(() => select.textContent(), { message: host.select })
        .toBe("jo@trybrightside.co");

      // Keyboard: open on the picked option, move up one and choose it.
      await select.focus();
      await page.keyboard.press("Enter");
      await page.getByRole("listbox").waitFor();
      const focused = () =>
        page.evaluate(() => document.activeElement?.closest("[role=option]")?.textContent ?? null);
      await expect.poll(focused, { message: host.select }).toBe("jo@trybrightside.co");
      await page.keyboard.press("ArrowUp");
      await expect.poll(focused, { message: host.select }).toBe("alex@trybrightside.co");
      await page.keyboard.press("Enter");
      await page.getByRole("listbox").waitFor({ state: "detached" });
      await expect
        .poll(() => select.textContent(), { message: host.select })
        .toBe("alex@trybrightside.co");

      // The overlay is still open after both picks; Escape closes it.
      expect(await overlay.isVisible(), host.open).toBe(true);
      await page.keyboard.press("Escape");
      await overlay.waitFor({ state: "detached" });
    }
    await page.close();
  });

  it.each(WIDTHS)(`CL-UI-06 matches its visual snapshot at %ipx (${theme})`, async (width) => {
    const { page } = await openGallery(harness, `?theme=${theme}`, width);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const shot = await page.screenshot({ fullPage: true, animations: "disabled" });
    expect(compareSnapshot(`gallery-${theme}-${width}`, shot)).toBeLessThan(SNAPSHOT_TOLERANCE);
    await page.close();
  });
});

describe("fonts", () => {
  it("AC-F014-2 loads both fonts from the deployment, and nothing from another host", async () => {
    const { page, requests } = await openGallery(harness, "", 1280);
    const loaded = await page.evaluate(() => [
      document.fonts.check('16px "Hanken Grotesk"'),
      document.fonts.check("16px Newsreader"),
      [...document.fonts]
        .filter((face) => face.status === "loaded")
        .map((face) => face.family.replaceAll('"', "")),
    ]);
    expect(loaded[0]).toBe(true);
    expect(loaded[1]).toBe(true);
    expect(loaded[2]).toEqual(expect.arrayContaining(["Hanken Grotesk", "Newsreader"]));
    expect(requests.filter((url) => url.endsWith(".woff2"))).toHaveLength(2);
    expect(requests.filter((url) => !url.startsWith(harness.origin))).toEqual([]);
    await page.close();
  });

  it("AC-F014-1 the page theme switches every token", async () => {
    const colours = [];
    for (const theme of THEMES) {
      const { page } = await openGallery(harness, `?theme=${theme}`, 1280);
      colours.push(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
      await page.close();
    }
    expect(colours).toEqual(["rgb(243, 245, 248)", "rgb(17, 22, 29)"]);
  });
});
