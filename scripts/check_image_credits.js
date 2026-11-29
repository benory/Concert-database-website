"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = process.argv[2] || path.resolve(__dirname, "..");
const code = fs.readFileSync(process.argv[3] || path.join(root, "assets/js/program.js"), "utf8");
const renderCode = code.slice(code.indexOf("  function displayImageSource("), code.indexOf("  function displayScan("));
assert.ok(renderCode.includes("short_name"), "Image credits must support short archive names");
const archives = JSON.parse(fs.readFileSync(path.join(root, "assets/data/archives.json"), "utf8"));
const editions = JSON.parse(fs.readFileSync(path.join(root, "assets/data/editions.json"), "utf8"));
const section = { hidden: true };
function element(tagName) {
  return {
    tagName, nodes: [],
    get textContent() { return this.nodes.map((node) => node.textContent).join(""); },
    set textContent(value) { this.nodes = [{ textContent: value }]; },
    append(...nodes) { this.nodes.push(...nodes); },
    replaceChildren(...nodes) { this.nodes = nodes; },
  };
}
const container = element("div");
const context = vm.createContext({
  document: {
    getElementById: (id) => id === "program-image-source-section" ? section : container,
    createElement: element,
    createTextNode: (textContent) => ({ textContent }),
  },
  URL,
  DB: { path: (value) => value, displayIdentifier: (id) => id.replace(/^(?:ARC|BIB|EDN):/, "").replaceAll("_", " ") },
  appendWithCitations: (node, text, titles) => { node.textContent = text; node.citationTitles = titles; },
});
vm.runInContext(renderCode, context);
const database = { archivesById: new Map(archives.map((archive) => [archive.id, archive])), editionsById: new Map(editions.map((edition) => [edition.id, edition])) };
for (const archive of archives) {
  context.displayImageSource({ image_source: archive.id, image_permissions: "yes" }, database);
  assert.equal(container.textContent, `Image reproduced by permission of ${archive.short_name || archive.name}.`);
  assert.equal(section.hidden, false);
}
for (const edition of editions) {
  const title = edition.container_title?.trim() || edition.article_title?.trim();
  context.displayImageSource({ image_source: edition.id, image_permissions: "yes" }, database);
  const credit = (title || context.DB.displayIdentifier(edition.id)).replace(/[.]+$/, "");
  assert.equal(container.textContent, `Image reproduced from ${credit}.${edition.rights ? `Rights: ${edition.rights}` : ""}`, "Publication image credit includes its source rights");
  assert.equal(container.nodes[1].tagName, "span", "Publication credits are not bold");
  assert.deepEqual(Array.from(container.nodes[1].citationTitles), [credit]);
  assert.equal(section.hidden, false);
}
context.displayImageSource({ image_source: "BIB:Bruxelles_1927", image_permissions: "yes" }, database);
assert.equal(container.textContent, "Image reproduced from Les Concerts populaires de Bruxelles.");
database.editionsById.set("BIB:blank", { container_title: "  ", article_title: "Article title.", author: "Author", publication_year: "1927" });
context.displayImageSource({ image_source: "BIB:blank", image_permissions: "yes" }, database);
assert.equal(container.textContent, "Image reproduced from Article title.");
context.displayImageSource({ image_source: "BIB:Unknown_publication", image_permissions: "yes" }, database);
assert.equal(container.textContent, "Image reproduced from Unknown publication.");
const fullName = "Full archive name";
for (const shortName of [undefined, "", "   ", " Short archive name "]) {
  database.archivesById.set("ARC:test", { name: fullName, short_name: shortName });
  context.displayImageSource({ image_source: "ARC:test", image_permissions: "yes" }, database);
  assert.equal(container.textContent, `Image reproduced by permission of ${shortName?.trim() || fullName}.`);
}
context.displayImageSource({ image_source: "ARC:test", image_permissions: "no" }, database);
assert.equal(section.hidden, true);
assert.equal(container.textContent, "");
context.displayImageSource({ image_source: "BIB:Bruxelles_1927", image_permissions: "no" }, database);
assert.equal(section.hidden, true);
assert.equal(container.textContent, "");
context.displayImageSource({ image_source: "", image_permissions: "yes" }, database);
assert.equal(section.hidden, true);

const findTag = (node, tag) => (node.tagName === tag ? [node] : []).concat((node.nodes || []).flatMap((child) => findTag(child, tag)));
for (const license of ["by-nc", "by-sa", "by-nc-sa"]) {
  const url = `https://creativecommons.org/licenses/${license}/4.0/`;
  database.editionsById.set("BIB:licensed", { container_title: "Licensed programs", rights: `CC ${license.toUpperCase()} 4.0`, rights_url: url });
  context.displayImageSource({ image_source: "BIB:licensed", image_permissions: "yes" }, database);
  assert.equal(findTag(container, "a")[0].href, url);
  assert.equal(findTag(container, "a")[0].rel, "license noopener noreferrer");
  assert.equal(findTag(container, "img").length, 1);
  assert.equal(findTag(container, "img")[0].alt, "", "Icon is decorative beside the full license name");
}
database.editionsById.set("BIB:statement", { container_title: "Other programs", rights: "In Copyright – NonCommercial Use Permitted", rights_url: "https://rightsstatements.org/vocab/InC-NC/1.0/" });
context.displayImageSource({ image_source: "BIB:statement", image_permissions: "yes" }, database);
assert.equal(findTag(container, "a")[0].href, "https://rightsstatements.org/vocab/InC-NC/1.0/");
assert.equal(findTag(container, "img").length, 0, "Rights statements are not Creative Commons licenses");
for (const url of [undefined, "javascript:alert(1)", "https://user:password@creativecommons.org/licenses/by/4.0/"]) {
  database.editionsById.set("BIB:statement", { container_title: "Other programs", rights: "Rights text", rights_url: url });
  context.displayImageSource({ image_source: "BIB:statement", image_permissions: "yes" }, database);
  assert.ok(container.textContent.endsWith("Rights: Rights text"));
  assert.equal(findTag(container, "a").length, 0, "Missing or unsafe URLs render as plain text");
}
database.editionsById.set("BIB:statement", { container_title: "Other programs", rights: "CC BY 4.0", rights_url: "https://creativecommons.org.example.com/licenses/by/4.0/" });
context.displayImageSource({ image_source: "BIB:statement", image_permissions: "yes" }, database);
assert.equal(findTag(container, "img").length, 0, "Only official license URLs receive the CC mark");
context.displayImageSource({ image_source: "BIB:statement", image_permissions: "no" }, database);
assert.equal(section.hidden, true);
assert.equal(container.textContent, "", "Licensed sources still require image permission to display");
context.displayImageSource({ image_source: "BIB:Bruxelles_1927", image_permissions: "yes" }, database);
assert.equal(container.textContent, "Image reproduced from Les Concerts populaires de Bruxelles.", "Switching to an unlicensed source clears previous rights");
console.log(`Image-credit checks passed for ${archives.length} archives, ${editions.length} publication titles, license links, CC badges, and permission protection`);
