"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = process.argv[2] || path.resolve(__dirname, "..");
const css = fs.readFileSync(process.argv[3] || path.join(root, "assets/css/site.css"), "utf8");
const compactLabels = new Set([
  ".site-brand small",
  ".site-footer",
  ".leaflet-control-attribution",
  ".timeline-endpoints",
  ".record-id",
  ".eyebrow",
  ".data-table th",
  ".record-heading-date-label",
  ".event-strip dt",
  ".source-note h2",
  ".chart-axis-label",
  ".authority-id",
  ".program-hits-label",
  ".scan-toolbar",
  ".scan-button",
  ".quiet-button, .text-button, .scan-button, .record-tab, .workspace-tab",
  ".section-heading span",
  ".person-role",
  ".person-preview-authorities a, .person-preview-authorities > span",
  ".authority-links a, .authority-links > span",
  ".analysis-controls label, .metric-switcher legend",
  ".analysis-card figcaption span, .analysis-card-heading span",
  ".analysis-chart-unit",
  ".analysis-card-actions > span",
  ".analysis-range-heading",
  ".metric-switcher button",
  ".analysis-activity-heading .analysis-controls select",
  ".analysis-ranking-switcher button",
  ".rank-detail",
  ".documentation-nav strong",
  ".map-status",
  ".date-control-head",
  ".timeline-control .date-control-head",
  ".record-dialog-button",
  ".record-permalink-label",
  "#share-dialog #share-permalink",
  ".search-meta",
  ".hero-poster-link",
  ".analysis-reset-button",
  ".person-preview-toggle"
]);
const scale = 0.85;
const rootSize = 16 * scale;
let readableStyles = 0;
let compactStyles = 0;
let exactSearchSize = false;
for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const selector = rule[1].trim().replace(/\s+/g, " ");
  for (const size of rule[2].matchAll(/font-size:\s*([\d.]+)(rem|px)?\s*;/g)) {
    const pixels = Number(size[1]) * (size[2] === "rem" ? rootSize : 1);
    if (pixels === 0) {
      assert.match(selector, /leaflet-control-zoom.*scan-zoom-button/, "Only CSS-drawn zoom icons may suppress their underlying text");
      continue;
    }
    assert.ok(pixels + 0.001 >= 12 * scale, `${selector} is below the scaled 10.2px minimum: ${pixels}px`);
    if (pixels + 0.001 < 14 * scale) {
      assert.ok(compactLabels.has(selector), `${selector} is ordinary text and must be at least 11.9px`);
      compactStyles++;
    } else readableStyles++;
    if (selector === ".hero-search-field input") {
      assert.equal(pixels, 13.6, "Search-field text must be exactly 13.6px");
      exactSearchSize = true;
    }
  }
}
assert.ok(exactSearchSize);
assert.match(css, /html\s*\{[^}]*font-size:\s*13\.6px;/, "Root font size must be scaled to 13.6px");
assert.ok(/body\s*\{[^}]*font-size:\s*12\.75px;/.test(css), "Default body text must be 12.75px");
assert.match(css, /h2\s*\{[^}]*font-size:\s*18\.7px;/, "Default section headings must be 18.7px");
assert.ok(readableStyles > compactStyles, "Most text styles must be at least 11.9px");
assert.match(css, /small,\s*sup,\s*sub\s*\{\s*font-size:\s*max\(10\.2px,\s*0\.833333em\)/, "Nested small text must not shrink below 10.2px");
console.log(`Typography passed: ${readableStyles} text styles at least 11.9px, ${compactStyles} secondary styles at least 10.2px, default body 12.75px, section headings 18.7px, search field exactly 13.6px`);
