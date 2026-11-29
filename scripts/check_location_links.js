"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = process.argv[2] || path.resolve(__dirname, "..");

function element(tagName) {
  const listeners = {};
  return {
    tagName, nodes: [],
    set textContent(text) { this.nodes = [text]; },
    get textContent() { return this.nodes.map((node) => typeof node === "string" ? node : node.textContent).join(""); },
    append(...nodes) { this.nodes.push(...nodes); },
    replaceChildren(...nodes) { this.nodes = nodes; },
    setAttribute(name, value) { this[name] = value; },
    addEventListener(name, handler) { listeners[name] = handler; },
    click() { listeners.click?.(); },
  };
}
const context = {
  URL,
  window: { location: { href: "https://example.org/" } },
  document: { currentScript: { src: "https://example.org/assets/js/core.js" }, createElement: element },
};
vm.runInNewContext(fs.readFileSync(path.join(root, "assets/js/core.js"), "utf8"), context);
const DB = context.window.ConcertDB;
const concert = { location: "Alumni Memorial Hall", city: "Ann Arbor", country: "United States", latitude: 42.28, longitude: -83.74, google_maps_url: "https://maps.app.goo.gl/example" };
const container = element("div");
let selected;
const options = { onMapSelect: (record) => { selected = record; } };
DB.renderLocation(container, concert, options);
assert.equal(container.nodes[0].tagName, "button");
assert.equal(container.nodes[0].href, undefined);
assert.equal(container.nodes[0]["aria-controls"], "concert-map");
container.nodes[0].click();
assert.equal(selected, concert);
assert.equal(container.textContent, "Alumni Memorial Hall, Ann Arbor, United States");
DB.renderLocation(container, { ...concert, latitude: undefined }, options);
assert.equal(container.nodes.length, 1, "Unmapped list locations remain plain text");
DB.renderLocation(container, { ...concert, google_maps_url: undefined }, options);
assert.equal(container.nodes[0].tagName, "button", "List action uses coordinates without needing Google Maps");
DB.renderLocation(container, { ...concert, location: undefined }, options);
assert.equal(container.nodes[0].textContent, "Ann Arbor");
DB.renderLocation(container, concert);
assert.equal(container.nodes[0].tagName, "a", "Individual concert retains its external map link");
assert.equal(container.nodes[0].href, concert.google_maps_url);
assert.equal(container.nodes[0].target, "_blank");
assert.equal(container.nodes[0].className, "location-link");
console.log("Location links: in-page map buttons, missing coordinates, city fallback, and individual Google Maps links passed");
