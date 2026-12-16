"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = process.argv[2] || path.resolve(__dirname, "..");
const scriptsRoot = process.argv[3] || path.join(root, "assets/js");

class Element {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.attributes = {};
    this.events = {};
    this.style = { setProperty: (key, value) => { this.style[key] = value; } };
    this.classList = { toggle() {} };
    this.value = "";
    this.innerHTML = "";
    this.textContent = "";
  }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(key, action) { this.events[key] = action; }
  add(option) { (this.options ||= []).push(option); }
  replaceChildren(...options) { this.options = options; }
  trigger(key) { this.events[key]?.(); }
}

const ids = ["edition-unit", "edition-count", "page", "year-chart", "ranking-chart", "place-table", "summary", "group", "place-filter", "ranking-more", "place-more",
  "ranking-visible-count", "place-visible-count", "start", "end", "date-output", "date-track", "date-reset", "first-year", "last-year",
  "ranking-title", "ranking-unit", "ranking-note", "activity-title", "country-filter", "place-title",
  "secondary-card", "places-panel", "performers-panel", "performers-title", "performers-unit", "performers-note",
  "performers-chart", "performers-more", "performers-visible-count"];
const nodes = new Map(ids.map((id) => [`analysis-${id}`, new Element()]));
const metrics = ["programs", "performances"].map((analysisMetric) => new Element({ analysisMetric }));
const groups = ["year", "decade"].map((analysisGroup) => new Element({ analysisGroup }));
const categories = ["composers", "pieces", "sources", "editions"].map((analysisRanking) => new Element({ analysisRanking }));
const secondary = ["performers", "places"].map((analysisSecondary) => new Element({ analysisSecondary }));
const editionCounts = ["concerts", "pieces"].map((analysisEditionCount) => new Element({ analysisEditionCount }));
const performersToggle = secondary.find((button) => button.dataset.analysisSecondary === "performers");
const placesToggle = secondary.find((button) => button.dataset.analysisSecondary === "places");
let persisted = "";
const context = {
  URL, URLSearchParams,
  window: { location: { href: "https://example.org/analysis/", pathname: "/analysis/", search: "" } },
  document: {
    currentScript: { src: "https://example.org/assets/js/core.js" },
    getElementById: (id) => nodes.get(id),
    querySelectorAll: (selector) => selector.includes("data-analysis-edition-count") ? editionCounts : selector.includes("data-analysis-ranking") ? categories
      : selector.includes("data-analysis-secondary") ? secondary : selector.includes("data-analysis-group") ? groups : metrics,
    querySelector: (selector) => selector.startsWith("#") ? nodes.get(selector.slice(1))
      : (selector.includes("data-analysis-edition-count") ? editionCounts : selector.includes("data-analysis-ranking") ? categories : selector.includes("data-analysis-secondary") ? secondary : selector.includes("data-analysis-group") ? groups : metrics).find((element) => element.attributes["aria-pressed"] === "true"),
  },
  history: { replaceState: (_a, _b, url) => { persisted = url; } },
  Option: function Option(text, value) { this.text = text; this.value = value; },
  fetch: async (resource) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(root, resource.replace(/^\//, "")), "utf8")) }),
};

function load(script) { vm.runInNewContext(fs.readFileSync(path.join(scriptsRoot, script), "utf8"), context); }

async function main() {
  load("core.js");
  load("bibliography.js");
  load("analysis-data.js");
  load("concert-results.js");
  const DB = context.window.ConcertDB;
  const A = context.window.ConcertAnalysisData;
  const database = await DB.loadData();
  const full = { start: A.bounds(database).min, end: A.bounds(database).max };
  assert.equal(A.selectedConcerts(database, full).length, database.concerts.length);
  assert.equal(A.range(database, "bad", null).start, 1915);
  assert.equal(A.range(database, 1892, 1900).end, 1915, "Old early-year URLs map to the combined bin");
  assert.equal(A.range(database, 9000, -1).end, database.maxYear);
  const early = A.selectedConcerts(database, { start: 1924, end: 1925 });
  assert.ok(early.length > 0 && early.length < database.concerts.length);
  assert.ok(early.every((concert) => concert.year >= 1924 && concert.year <= 1925));
  assert.ok(!early.some((concert) => !concert.year));
  assert.equal(A.selectedConcerts(database, { ...full, place: "Unknown place" }).length, 0);
  const germanConcerts = database.concerts.filter((concert) => concert.country === "Germany");
  assert.equal(A.selectedConcerts(database, { ...full, country: "Germany" }).length, germanConcerts.length);
  assert.equal(A.selectedConcerts(database, { ...full, country: "Germany", place: "Innsbruck, Austria" }).length, 0);
  const germanEarly = A.selectedConcerts(database, { start: 1924, end: 1925, country: "Germany" });
  assert.ok(germanEarly.length > 0 && germanEarly.every((concert) => concert.country === "Germany" && concert.year >= 1924 && concert.year <= 1925));
  const unknownCountries = database.concerts.filter((concert) => !String(concert.country || "").trim());
  assert.equal(A.selectedConcerts(database, { ...full, country: "Country not recorded" }).length, unknownCountries.length);
  assert.equal(context.window.ConcertResults.authorityConcerts(database, { country: "Country not recorded" }).length, unknownCountries.length,
    "Country links into the concert browser must include missing-country records too");
  assert.equal(context.window.ConcertResults.authorityConcerts(database, { country: "Germany" }).length, germanConcerts.length);
  assert.equal(A.selectedConcerts(database, { ...full, country: "Unknown country" }).length, 0);

  for (const type of Object.keys(A.types)) {
    const ranked = A.ranking(database, early, type);
    assert.ok(ranked.every((row, index) => !index || ranked[index - 1].count >= row.count));
    assert.ok(ranked.every((row) => [...row.concertIds].every((id) => early.some((concert) => concert.id === id))));
    assert.equal(A.ranking(database, [], type).length, 0);
  }
  const allComposers = A.ranking(database, database.concerts, "composers");
  for (const row of allComposers.filter((row) => row.id)) {
    assert.equal(row.name, database.composersById.get(row.id)?.name || DB.displayIdentifier(row.id));
    assert.equal(row.count, database.programs.filter((program) => program.composer_ids.includes(row.id)
      && database.concertsById.has(program.concert_id)).length);
  }

  // Deliberately identical titles are only provisional groups. Different composer
  // authorities must remain separate; multiple references/roles never overcount.
  const program = { work_name: "Ave Maria", composer_ids: ["COM:A", "COM:A"], source_ids: ["SRC:A", "SRC:A"], edition: "EDN:A; EDN:B; EDN:A" };
  const fixture = {
    ...database,
    composersById: new Map([["COM:A", { name: "Josquin" }], ["COM:B", { name: "Other composer" }]]),
    sourcesById: new Map([["SRC:A", { sigla: "D-Bas", alias: "Bamberg" }]]),
    editionsById: new Map([["EDN:A", { container_title: "Edition A" }], ["EDN:B", { container_title: "Edition B" }]]),
    peopleById: new Map([["PER:A", { name: "Authority name" }]]),
  };
  const concerts = [
    { id: "one", programs: [program, { ...program }, { ...program, composer_ids: ["COM:B"] }], direction: [{ id: "PER:A", name: "Printed name" }], performers: [{ id: "PER:A", name: "Printed name", role: "Violin" }], introduction: [{ id: "PER:B", name: "Speaker" }] },
    { id: "two", programs: [program], direction: [{ id: "PER:A", name: "Printed name" }], performers: [] },
  ];
  const pieces = A.ranking(fixture, concerts, "pieces");
  assert.equal(pieces.length, 2);
  assert.equal(pieces[0].count, 2);
  assert.equal(pieces[0].items, 3);
  assert.equal(A.ranking(fixture, concerts, "composers")[0].count, 3);
  assert.equal(A.ranking(fixture, concerts, "sources")[0].name, 'D-Bas ("Bamberg")');
  assert.equal(A.ranking(fixture, concerts, "sources")[0].count, 2);
  const editions = A.ranking(fixture, concerts, "editions");
  assert.equal(editions.length, 2);
  assert.ok(editions.every((row) => row.count === 2));
  assert.ok(A.ranking(fixture, concerts, "editions", "pieces").every((row) => row.count === 4),
    "Count an edition once per program entry, including repeated pieces but excluding duplicate edition IDs within an entry");
  const performers = A.ranking(fixture, concerts, "performers");
  assert.equal(performers.length, 1);
  assert.equal(performers[0].name, "Authority name");
  assert.equal(performers[0].count, 2);
  assert.deepEqual([...performers[0].roles].sort(), ["Director", "Violin"]);
  const activity = A.activity(database, early, { group: "year", metric: "programs" });
  assert.equal(activity.length, database.maxYear - 1915 + 1, "The time axis begins with one combined early bin");
  const historic = database.concerts.filter((concert) => concert.year && concert.year <= 1915);
  const combined = A.selectedConcerts(database, { start: 1915, end: 1915 });
  assert.equal(combined.length, historic.length);
  assert.ok(!combined.some((concert) => !concert.year));
  assert.equal(A.activity(database, database.concerts, { group: "year", metric: "programs" })[0][1], historic.length);
  assert.equal(A.activity(database, database.concerts, { group: "decade", metric: "programs" })[0][1], historic.length);
  assert.equal(A.activity(database, database.concerts, { group: "year", metric: "performances" })[0][1], historic.reduce((sum, concert) => sum + concert.programs.length, 0));
  assert.equal(activity.reduce((sum, [, n]) => sum + n, 0), early.length);

  // Exercise the real page controller: toggles, live slider, place intersection,
  // reset, independent expansion state, empty results and persisted chronology.
  DB.setupPersonPreviews = () => {};
  DB.showError = (_page, error) => { throw error; };
  context.window.location.search = "?breakdown=country";
  load("analysis.js");
  await new Promise(setImmediate);
  const get = (id) => nodes.get(`analysis-${id}`);
  assert.equal(get("page").attributes["aria-busy"], "false");
  assert.equal(get("performers-panel").hidden, false, "Performers is shown by default");
  assert.equal(get("places-panel").hidden, true);
  assert.equal(performersToggle.attributes["aria-pressed"], "true");
  assert.ok(!persisted.includes("breakdown="), "Old comparison URLs return to ordinary totals");
  assert.ok(get("country-filter").options.every((option) => option.value !== "Country not recorded" && option.value !== "__compare__"), "Only named countries appear in the dropdown");
  for (const option of get("country-filter").options) {
    const count = A.selectedConcerts(database, { ...full, country: option.value }).length;
    assert.equal(option.text, `${option.value} [${count.toLocaleString()}]`);
  }
  assert.equal(get("activity-title").textContent, "Programs by Year");
  const shadedBars = [...get("year-chart").innerHTML.matchAll(/<rect[^>]*style="fill:rgb\((\d+), (\d+), (\d+)\)"[^>]*><title>[^<]*: (\d+)<\/title>/g)]
    .map((match) => ({ count: Number(match[4]), brightness: Number(match[1]) + Number(match[2]) + Number(match[3]) }))
    .sort((a, b) => a.count - b.count);
  assert.ok(shadedBars.length > 1);
  assert.ok(shadedBars[0].brightness > shadedBars.at(-1).brightness, "Higher counts must receive darker green shades");
  assert.ok(shadedBars.every((bar, index) => !index || bar.brightness <= shadedBars[index - 1].brightness), "Shading follows counts consistently");
  get("year-chart").clientWidth = 272;
  metrics[1].trigger("click");
  assert.equal(get("activity-title").textContent, "Performed items by Year");
  assert.match(get("year-chart").innerHTML, /viewBox="0 0 272 195.5"/, "Narrow charts must preserve axis labels at the requested design scale");
  delete get("year-chart").clientWidth;
  groups[1].trigger("click");
  assert.equal(groups[1].attributes["aria-pressed"], "true");
  assert.equal(groups[0].attributes["aria-pressed"], "false");
  assert.match(persisted, /group=decade/);
  assert.equal(get("activity-title").textContent, "Performed items by Decade");
  assert.match(get("year-chart").innerHTML, /1916–1919/);
  metrics[0].trigger("click");
  assert.equal(get("activity-title").textContent, "Programs by Decade");
  groups[0].trigger("click");
  assert.equal(groups[0].attributes["aria-pressed"], "true");
  assert.ok(!persisted.includes("group="));
  assert.equal(get("start").min, 1915);
  assert.equal(get("first-year").textContent, "≤1915");
  assert.match(get("year-chart").innerHTML, /class="chart-axis-label"[^>]*>≤1915<\/text>/);
  assert.ok(!get("year-chart").innerHTML.includes('>1892<'));
  assert.match(get("ranking-title").textContent, /composers/);
  assert.match(get("ranking-chart").innerHTML, /data-person-preview/);
  assert.match(get("summary").innerHTML, new RegExp(`${database.concerts.length} concert programs`));
  assert.ok(!get("summary").innerHTML.includes("≤1915"), "Summary omits the default chronology");
  get("start").value = "1924";
  get("end").value = "1925";
  get("start").trigger("input");
  assert.equal(get("date-output").textContent, "1924–1925");
  assert.equal(get("activity-title").textContent, "Programs, 1924–25");
  assert.equal(get("ranking-title").textContent, "Most frequently programmed composers, 1924–25");
  assert.equal(get("performers-title").textContent, "Most frequent performers and directors, 1924–25");
  assert.equal(get("place-title").textContent, "Places, 1924–25");
  metrics[1].trigger("click");
  assert.equal(get("activity-title").textContent, "Performed items, 1924–25");
  metrics[0].trigger("click");
  assert.match(get("summary").innerHTML, new RegExp(`${early.length} concert programs`));
  assert.ok(!get("summary").innerHTML.includes("1924–1925"), "The summary omits dates already shown in chart titles");
  assert.match(persisted, /start=1924/);
  assert.match(persisted, /end=1925/);
  assert.match(get("year-chart").innerHTML, /is-outside-range/);
  assert.match(get("ranking-chart").innerHTML, /from=1924/);
  assert.match(get("ranking-chart").innerHTML, /to=1925/);
  const placeLink = new URL(get("place-table").innerHTML.match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&"), "https://example.org");
  assert.equal(placeLink.pathname, "/concerts/");
  assert.ok(placeLink.searchParams.get("place"));
  assert.equal(placeLink.searchParams.get("from"), "1924");
  assert.equal(placeLink.searchParams.get("to"), "1925");
  const linkedConcerts = context.window.ConcertResults.authorityConcerts(database, { place: placeLink.searchParams.get("place") });
  assert.ok(linkedConcerts.length);
  assert.ok(linkedConcerts.every((concert) => A.placeKey(concert) === placeLink.searchParams.get("place")));

  categories[1].trigger("click");
  assert.equal(get("ranking-note").textContent, "Grouped provisionally by composer and transcribed title.");
  assert.match(get("ranking-chart").innerHTML, /<i>/);
  const pieceDestination = new URL(get("ranking-chart").innerHTML.match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&"), "https://example.org");
  assert.equal(pieceDestination.pathname, "/concerts/");
  assert.equal(pieceDestination.searchParams.get("piece"), A.ranking(database, early, "pieces")[0].key);
  assert.equal(pieceDestination.searchParams.get("from"), "1924");
  assert.equal(pieceDestination.searchParams.get("to"), "1925");
  get("place-filter").value = "Innsbruck, Austria";
  get("place-filter").trigger("change");
  const placeDestination = new URL(get("ranking-chart").innerHTML.match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&"), "https://example.org");
  assert.equal(placeDestination.searchParams.get("place"), "Innsbruck, Austria");
  get("place-filter").value = "";
  get("place-filter").trigger("change");
  assert.match(persisted, /ranking=pieces/);
  for (const category of categories.slice(2)) {
    category.trigger("click");
    assert.equal(get("ranking-unit").textContent, "Concerts");
    assert.ok(get("ranking-title").textContent.endsWith(", 1924–25"));
  }
  const leftChart = get("ranking-chart").innerHTML;
  performersToggle.trigger("click");
  assert.equal(get("ranking-chart").innerHTML, leftChart, "Right toggles leave the left ranking unchanged");
  assert.equal(get("places-panel").hidden, true);
  assert.equal(get("performers-panel").hidden, false);
  assert.match(get("performers-title").textContent, /performers/);
  assert.match(get("performers-chart").innerHTML, /from=1924/);
  assert.match(get("performers-chart").innerHTML, /to=1925/);
  assert.match(persisted, /ranking=editions/);
  assert.ok(!persisted.includes("secondary="), "Performers is the default view");
  categories[1].trigger("click");
  assert.equal(performersToggle.attributes["aria-pressed"], "true", "Left toggles leave Performers selected on the right");
  assert.equal(get("performers-panel").hidden, false);
  get("place-filter").value = "Unknown place";
  get("place-filter").trigger("change");
  assert.match(get("summary").innerHTML, /<span>Unknown place<\/span>/);
  assert.match(get("ranking-chart").innerHTML, /No pieces recorded/);
  assert.match(get("performers-chart").innerHTML, /No performers recorded/);
  assert.match(get("place-table").innerHTML, /No places match/);
  get("place-filter").value = "";
  get("start").value = "1915";
  get("end").value = "1915";
  get("start").trigger("input");
  assert.equal(get("date-output").textContent, "≤1915");
  assert.equal(get("activity-title").textContent, "Programs, ≤1915");
  assert.match(get("summary").innerHTML, new RegExp(`${historic.length} concert programs`));
  assert.equal(get("start").attributes["aria-valuetext"], "≤1915");
  get("date-reset").trigger("click");
  assert.equal(get("date-reset").hidden, true);
  assert.equal(get("activity-title").textContent, "Programs by Year");
  assert.equal(get("place-title").textContent, "Places");
  assert.equal(get("performers-title").textContent, "Most frequent performers and directors");
  assert.match(get("summary").innerHTML, new RegExp(`${database.concerts.length} concert programs`));
  categories[0].trigger("click");
  assert.equal((get("ranking-chart").innerHTML.match(/role="listitem"/g) || []).length, 20);
  get("ranking-more").trigger("click");
  assert.equal((get("ranking-chart").innerHTML.match(/role="listitem"/g) || []).length, allComposers.length);
  get("ranking-more").trigger("click");
  assert.equal((get("ranking-chart").innerHTML.match(/role="listitem"/g) || []).length, 20);

  categories[2].trigger("click");
  const sourceRows = A.ranking(database, database.concerts, "sources").slice(0, 20);
  const printRows = sourceRows.filter((row) => row.source?.sigla?.match(/^(.+?)\s+\([^()]*\d{4}[^()]*\)$/));
  assert.ok(printRows.length, "The source ranking includes printed sources");
  for (const row of printRows) {
    const title = row.source.sigla.match(/^(.+?)\s+\([^()]*\d{4}[^()]*\)$/)[1];
    assert.ok(get("ranking-chart").innerHTML.includes(`<i>${DB.escapeHtml(title)}</i>${DB.escapeHtml(row.name.slice(title.length))}`),
      "Print titles are italicized while their publication details remain upright");
  }
  for (const row of sourceRows.filter((row) => !printRows.includes(row))) {
    assert.ok(get("ranking-chart").innerHTML.includes(`>${DB.escapeHtml(row.name)}</a>`), "Manuscript labels remain upright");
  }
  categories[3].trigger("click");
  const allEditions = A.ranking(database, database.concerts, "editions");
  assert.equal((get("ranking-chart").innerHTML.match(/role="listitem"/g) || []).length, 12, "Editions initially show twelve entries");
  assert.ok(!get("ranking-chart").innerHTML.includes('class="rank-detail"'), "Editions use a single citation rather than a separate detail line");
  const editionLabels = [...get("ranking-chart").innerHTML.matchAll(/<span class="rank-label">(.*?)<\/span><span class="rank-track"/g)].map((match) => match[1]);
  allEditions.slice(0, 12).forEach((row, index) => {
    const label = editionLabels[index];
    if (row.edition) {
      const credit = row.edition.author || row.edition.editor;
      if (credit) assert.ok(label.includes(DB.escapeHtml(credit)), "Compact edition labels retain their author or editor");
      if (row.edition.publication_year) assert.ok(label.endsWith(`(${DB.escapeHtml(row.edition.publication_year)})</a>`), "Compact edition labels retain their publication year");
    } else {
      assert.ok(label.includes(DB.escapeHtml(row.name)), "Unmatched edition labels retain the entered wording");
    }
    if (row.edition?.container_title) assert.ok(editionLabels[index].includes("<cite>"), "Book and journal titles remain italicized");
    const destination = new URL(editionLabels[index].match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&"), "https://example.org");
    assert.equal(destination.pathname, "/concerts/");
    assert.equal(destination.searchParams.get(row.id ? "edition" : "edition_text"), row.id || row.name);
    const filters = { edition: destination.searchParams.get("edition"), editionText: destination.searchParams.get("edition_text") };
    assert.equal(context.window.ConcertResults.authorityConcerts(database, filters).length, row.count,
      "Edition links return precisely the concerts counted by the analysis ranking");
  });
  assert.equal(get("edition-count").hidden, false);
  assert.equal(get("ranking-unit").hidden, true);
  assert.equal(get("edition-unit").hidden, false);
  assert.equal(get("edition-unit").textContent, "Concerts");
  const performersBeforeEditionToggle = get("performers-chart").innerHTML;
  editionCounts[1].trigger("click");
  const perPieceEditions = A.ranking(database, database.concerts, "editions", "pieces");
  assert.equal(get("ranking-unit").textContent, "Pieces");
  assert.equal(get("edition-unit").textContent, "Pieces");
  assert.match(get("ranking-chart").attributes["aria-label"], /ranked by pieces/);
  assert.match(get("ranking-note").textContent, /once per performed piece/);
  assert.match(persisted, /edition_count=pieces/);
  assert.equal((get("ranking-chart").innerHTML.match(/role="listitem"/g) || []).length, 12);
  assert.equal(get("performers-chart").innerHTML, performersBeforeEditionToggle, "The edition toggle leaves performer counts unchanged");
  const displayedPieceCounts = [...get("ranking-chart").innerHTML.matchAll(/<strong title="(\d+) pieces"/g)].map((match) => Number(match[1]));
  assert.deepEqual(displayedPieceCounts, Array.from(perPieceEditions.slice(0, 12), (row) => row.count));
  editionCounts[0].trigger("click");
  assert.equal(get("ranking-unit").textContent, "Concerts");
  assert.ok(!persisted.includes("edition_count="));
  const aubryIndex = allEditions.slice(0, 12).findIndex((row) => row.id === "EDN:Aubry_1908");
  assert.ok(aubryIndex >= 0);
  assert.ok(editionLabels[aubryIndex].endsWith("(1908)</a>"));
  assert.ok(!editionLabels[aubryIndex].includes("Paris"));
  assert.ok(!get("ranking-chart").innerHTML.includes("Early Bodleian Music"));
  get("ranking-more").trigger("click");
  assert.equal((get("ranking-chart").innerHTML.match(/role="listitem"/g) || []).length, allEditions.length);
  assert.equal(get("ranking-more").textContent, "Show top 12");
  get("ranking-more").trigger("click");
  assert.equal((get("ranking-chart").innerHTML.match(/role="listitem"/g) || []).length, 12);
  categories[0].trigger("click");

  assert.equal(get("edition-count").hidden, true);
  assert.equal(get("edition-unit").hidden, true);
  assert.equal(get("ranking-unit").hidden, false);
  const allPerformers = A.ranking(database, database.concerts, "performers");
  const performerDetails = [...get("performers-chart").innerHTML.matchAll(/<div class="ranked-bar"[^>]*>(.*?)<span class="rank-track"/g)].map((match) => match[1]);
  allPerformers.slice(0, 12).forEach((row, index) => {
    const person = { ...database.people.get(row.id || DB.normalize(row.name)), ...row.person };
    const expected = String(person.position || "").trim() || [...row.roles].join(" · ");
    if (expected) assert.ok(performerDetails[index].includes(`<small class="rank-detail">${DB.escapeHtml(expected)}</small>`),
      "The People sheet Position takes priority over program roles in descriptions");
  });
  assert.equal((get("performers-chart").innerHTML.match(/role="listitem"/g) || []).length, 12);
  get("performers-more").trigger("click");
  assert.equal((get("performers-chart").innerHTML.match(/role="listitem"/g) || []).length, allPerformers.length);
  assert.equal(get("performers-more").textContent, "Show top 12");
  assert.equal((get("ranking-chart").innerHTML.match(/role="listitem"/g) || []).length, 20, "Performer expansion does not expand composers");
  placesToggle.trigger("click");
  assert.equal(get("places-panel").hidden, false);
  assert.equal(get("performers-panel").hidden, true);
  assert.match(persisted, /secondary=places/);
  assert.equal((get("place-table").innerHTML.match(/<tr>/g) || []).length, 17);
  get("place-more").trigger("click");
  assert.equal(get("place-more").attributes["aria-expanded"], "true");
  assert.equal(get("place-more").textContent, "Show top 17");
  performersToggle.trigger("click");
  assert.equal((get("performers-chart").innerHTML.match(/role="listitem"/g) || []).length, allPerformers.length, "Performer expansion survives switching to Places and back");
  get("performers-more").trigger("click");
  assert.equal((get("performers-chart").innerHTML.match(/role="listitem"/g) || []).length, 12);

  get("place-filter").value = "Innsbruck, Austria";
  get("country-filter").value = "Germany";
  get("country-filter").trigger("change");
  assert.equal(get("place-filter").value, "", "Changing country clears a place outside that country");
  assert.ok(get("place-filter").options.every((option) => !option.value || option.value.endsWith(", Germany") || option.value === "Germany"));
  assert.match(persisted, /country=Germany/);
  assert.equal(get("ranking-title").textContent, "Most frequently programmed composers in Germany");
  assert.equal(get("performers-title").textContent, "Most frequent performers and directors in Germany");
  assert.equal(get("place-title").textContent, "Places in Germany");
  assert.equal(get("activity-title").textContent, "Programs in Germany");
  assert.ok(!persisted.includes("breakdown="));
  assert.match(get("summary").innerHTML, new RegExp(`${germanConcerts.length} concert programs`));
  assert.match(get("ranking-chart").innerHTML, /country=Germany/);
  assert.match(get("performers-chart").innerHTML, /country=Germany/);
  const countryPlaceLink = new URL(get("place-table").innerHTML.match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&"), "https://example.org");
  assert.equal(countryPlaceLink.searchParams.get("country"), "Germany");
  assert.ok(!get("place-table").innerHTML.includes("Austria"));
  get("start").value = "1924";
  get("end").value = "1925";
  get("start").trigger("input");
  assert.match(get("summary").innerHTML, new RegExp(`${germanEarly.length} concert programs`));
  assert.equal(get("ranking-title").textContent, "Most frequently programmed composers in Germany, 1924–25");
  get("place-filter").value = "Nuremberg, Germany";
  get("place-filter").trigger("change");
  assert.equal(get("ranking-title").textContent, "Most frequently programmed composers in Nuremberg, Germany, 1924–25");
  get("place-filter").value = "";
  get("place-filter").trigger("change");
  get("date-reset").trigger("click");
  assert.match(get("summary").innerHTML, new RegExp(`${germanConcerts.length} concert programs`));
  get("country-filter").value = "";
  get("country-filter").trigger("change");
  assert.match(get("summary").innerHTML, new RegExp(`${database.concerts.length} concert programs`));
  assert.ok(!persisted.includes("country="));
  get("start").value = String(database.maxYear);
  get("end").value = String(database.maxYear - 1);
  get("start").trigger("input");
  assert.equal(get("start").value, get("end").value, "Slider handles cannot cross");
  assert.equal(get("activity-title").textContent, `Programs, ${get("start").value}`);
  context.window.location.search = "?ranking=performers&start=1924&end=1925";
  load("analysis.js");
  await new Promise(setImmediate);
  assert.match(get("ranking-title").textContent, /composers/, "Old performer links leave the left side on composers");
  assert.equal(get("performers-panel").hidden, false, "Old performer links open Performers on the right");
  assert.ok(!persisted.includes("secondary="), "Performers is the default view");
  assert.ok(!persisted.includes("ranking=performers"));
  assert.match(persisted, /start=1924/);
  assert.match(persisted, /end=1925/);
  get("country-filter").value = "Czechia";
  get("country-filter").trigger("change");
  get("date-reset").trigger("click");
  assert.equal(get("ranking-title").textContent, "Most frequently programmed composers in Czechia");
  get("start").value = "1956";
  get("end").value = "1959";
  get("start").trigger("input");
  assert.equal(get("ranking-title").textContent, "Most frequently programmed composers in Czechia, 1956–59");
  assert.equal(get("activity-title").textContent, "Programs in Czechia, 1956–59");
  context.window.location.search = "?secondary=places";
  load("analysis.js");
  await new Promise(setImmediate);
  assert.equal(get("places-panel").hidden, false, "Places remains selectable through a direct URL");
  assert.equal(get("performers-panel").hidden, true);
  assert.match(persisted, /secondary=places/);
  console.log(`Analysis passed: ${database.concerts.length} concerts; independent repertory and people/place toggles, legacy performer links, five rankings, country filters, missing countries, chronology, toggles, resets, empty results and expansion.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
