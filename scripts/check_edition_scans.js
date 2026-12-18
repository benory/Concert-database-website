"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = process.argv[2] || path.resolve(__dirname, "..");
function element(tagName) {
  return {
    tagName: tagName.toUpperCase(), nodes: [], dataset: {}, attributes: {}, parent: null,
    append(...nodes) { nodes.forEach((node) => { node.parent = this; }); this.nodes.push(...nodes); },
    setAttribute(name, value) { this.attributes[name] = value; },
    closest(tag) { return this.tagName === tag.toUpperCase() ? this : this.parent?.closest(tag) || null; },
    get children() { return this.nodes.filter((node) => node.tagName); },
    get textContent() { return this.nodes.map((node) => node.textContent).join(""); },
    set textContent(value) { this.nodes = [{ textContent: value }]; },
  };
}
const context = {
  URL, URLSearchParams,
  window: { location: { href: "https://example.org/" } },
  document: { currentScript: { src: "https://example.org/assets/js/core.js" }, createElement: element, createTextNode: (textContent) => ({ textContent }) },
  fetch: async (resource) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(root, resource.replace(/^\//, "")), "utf8")) }),
};
for (const script of ["core", "bibliography", "program-details"]) vm.runInNewContext(fs.readFileSync(path.join(root, `assets/js/${script}.js`), "utf8"), context);
function links(node) { return [...(node.tagName === "A" ? [node] : []), ...node.children.flatMap(links)]; }
async function main() {
  const database = await context.window.ConcertDB.loadData();
  const sample = database.programs.find((program) => program.piece_id === "CON:1924_12_17a_p12");
  assert.deepEqual(Array.from(sample.edition_scan_ids), ["SCN:Josquin_1923_35–40"], "The renamed Edition Scan column retains its ID");
  const scan = database.editionScansById.get(sample.edition_scan_ids[0]);
  assert.equal(scan.edition_id, "EDN:Josquin_1923");
  assert.equal(scan.scan_url, "https://programs.concertsdatabase.org/edition-scans/pdf/SCN-Josquin_1923_35-40.pdf");
  const render = (program) => {
    const container = element("div");
    context.window.ConcertProgramDetails.displayProgramReferences(container, program, database);
    return links(container);
  };
  const scores = render(sample).filter((link) => link.dataset.editionScan);
  assert.equal(scores.length, 1);
  assert.equal(scores[0].href, scan.scan_url);
  assert.equal(scores[0].attributes["aria-haspopup"], undefined, "Scores replace the image viewer rather than opening a dialog");
  assert.equal(scores[0].attributes["aria-controls"], "concert-program-preview");
  assert.equal(scores[0].textContent, "View score");
  assert.equal(render({ ...sample, edition_scan_ids: [scan.id, scan.id] }).filter((link) => link.dataset.editionScan).length, 1);
  assert.equal(render({ ...sample, edition_scan_ids: ["SCN:Unknown"] }).filter((link) => link.dataset.editionScan).length, 0);
  assert.equal(render({ ...sample, edition_scan_ids: [] }).filter((link) => link.dataset.editionScan).length, 0, "A matching title or edition does not infer a scan");
  assert.ok(render({ ...sample, edition_scan_ids: [], work_edition_scan: "https://example.org/legacy.pdf" }).some((link) => link.href === "https://example.org/legacy.pdf"), "Existing edition scan URLs still work");
  const suppressionProbe = { ...scan, id: 'SCN:SuppressionProbe', suppress: true };
  database.editionScansById.set(suppressionProbe.id, suppressionProbe);
  assert.equal(render({ ...sample, edition_scan_ids: [suppressionProbe.id] }).filter((link) => link.dataset.editionScan).length, 0, 'Suppression hides score links even if a URL remains');
  database.editionScansById.delete(suppressionProbe.id);
  const previews = JSON.parse(fs.readFileSync(path.join(root, "assets/data/edition-scan-previews.json"), "utf8"));
  for (const entry of previews) {
    assert.ok(database.editionScansById.has(entry.id));
    assert.equal(entry.pages.length, entry.page_count);
    entry.pages.forEach((page, index) => {
      assert.equal(page.page, index + 1);
      assert.ok(page.url.startsWith("/assets/images/edition-scans/"));
      assert.ok(fs.statSync(path.join(root, page.url)).size > 0);
      assert.ok(page.pixel_width >= 1800 && page.pixel_height > 0);
    });
  }
  for (const suppressed of database.editionScans.filter((entry) => entry.suppress)) {
    assert.equal(suppressed.scan_url, undefined, 'Suppressed scan has no public PDF URL');
    assert.ok(!previews.some((entry) => entry.id === suppressed.id), 'Suppressed scan has no public preview');
  }
  assert.equal(previews.find((entry) => entry.id === scan.id).page_count, 6);
  console.log("Edition scans: explicit IDs, edition references, legacy URLs, duplicate/unknown IDs and all six score pages passed.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
