// @ts-check
// CR-195: the company list's files. What the script packs is read back with
// the API's own description of the files (`@ce/core/company-directory`), so the two cannot
// drift apart. Nothing is downloaded; the domains are reserved ones.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gunzipSync } from "node:zlib";
import { DIRECTORY_FORMAT, mayHold, rowOf } from "@ce/core/company-directory";
import { newestRelease, placeFiles, trimQuery } from "../overture.mjs";
import { packDirectory } from "../pack.mjs";

const LINES = [
  "GB\tdental_clinic\thealth_care/dental_clinic\tHarbor Dental\tharbor.example\tENG\tLeeds\t1",
  "US\tdental_clinic\thealth_care/dental_clinic\tPine Dental\tpine.example\tCA\tFresno\t2",
  "US\tdental_clinic\thealth_care/dental_clinic\tKiln Dental\tkiln.example\tNY\tAlbany\t1",
  "US\tdental_clinic\thealth_care/dental_clinic\tLumen Dental\tlumen.example\tNY\tBuffalo\t1",
  "US\troofing\tcontractor/roofing\tFieldnote Roofs\tfieldnote.example\t\t\t1",
];

async function* lines() {
  yield* LINES;
}

/** @param {string} body */
const answering = (body) => async () => new Response(body);

describe("the company list's files", () => {
  it("CR-195 packs each country's companies by kind, and the API's format reads them back", async () => {
    /** @type {Map<string, Buffer>} */
    const files = new Map();
    const manifest = await packDirectory(lines(), {
      release: "r1",
      attribution: "Test data",
      blockRows: 2,
      append: (name, data) =>
        files.set(name, Buffer.concat([files.get(name) ?? Buffer.alloc(0), Buffer.from(data)])),
    });
    assert.equal(manifest.format, DIRECTORY_FORMAT);
    assert.deepEqual(manifest.countries, [
      { code: "GB", companies: 1 },
      { code: "US", companies: 4 },
    ]);
    const index = JSON.parse(String(files.get("US.json")));
    assert.deepEqual(index.regions, [
      { code: "CA", companies: 1, towns: ["Fresno"] },
      { code: "NY", companies: 2, towns: ["Albany", "Buffalo"] },
    ]);
    const { blocks, rows, path } = index.kinds.dental_clinic;
    assert.deepEqual([rows, path, blocks.length], [3, "health_care/dental_clinic", 2]);
    /** @param {[number, number, number, string, string]} block */
    const read = ([offset, length]) =>
      String(
        gunzipSync(/** @type {Buffer} */ (files.get("US.bin")).subarray(offset, offset + length)),
      )
        .split("\n")
        .map(rowOf);
    assert.deepEqual(read(blocks[0])[0], {
      name: "Pine Dental",
      domain: "pine.example",
      region: "CA",
      town: "Fresno",
      places: 2,
    });
    assert.deepEqual(
      blocks.map((/** @type {any} */ block) => mayHold(block, "NY")),
      [true, true],
    );
    assert.equal(mayHold(blocks[1], "CA"), false);
    assert.equal(read(index.kinds.roofing.blocks[0])[0]?.domain, "fieldnote.example");
  });

  it("CR-195 refuses to write a list with no companies", async () => {
    const none = async function* () {
      yield "";
    };
    await assert.rejects(
      packDirectory(none(), { release: "r1", attribution: "Test data", append: () => undefined }),
      /no companies/,
    );
  });

  it("CR-195 finds the newest release and its files of places", async () => {
    const releases =
      "<Prefix>release/</Prefix><Prefix>release/2026-11-18.0/</Prefix><Prefix>release/2026-12-16.0/</Prefix>";
    assert.equal(await newestRelease(answering(releases)), "2026-12-16.0");
    const files = await placeFiles(
      answering("<Key>release/r/theme=places/type=place/a.parquet</Key><Key>release/r/x</Key>"),
      "r",
    );
    assert.equal(files.length, 1);
    await assert.rejects(placeFiles(answering(""), "gone"), /no places in release gone/);
  });

  it("CR-195 reads no phone number, email or street address", () => {
    const query = trimQuery("in.parquet", "out.parquet", ["US"]);
    assert.doesNotMatch(query, /phones|emails|freeform|postcode|socials/);
    assert.match(query, /country IN \('US'\)/);
  });
});
