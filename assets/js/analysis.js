(function () {
  "use strict";

  const DB = window.ConcertDB;
  const Analysis = window.ConcertAnalysisData;
  const page = document.getElementById("analysis-page");
  if (!DB || !Analysis || !page) return;

  const yearChart = document.getElementById("analysis-year-chart");
  const rankingChart = document.getElementById("analysis-ranking-chart");
  const placeTable = document.getElementById("analysis-place-table");
  const summary = document.getElementById("analysis-summary");
  const placeSelect = document.getElementById("analysis-place-filter");
  const countrySelect = document.getElementById("analysis-country-filter");
  const rankingMore = document.getElementById("analysis-ranking-more");
  const placeMore = document.getElementById("analysis-place-more");
  const rankingVisibleCount = document.getElementById("analysis-ranking-visible-count");
  const startInput = document.getElementById("analysis-start");
  const endInput = document.getElementById("analysis-end");
  const rangeOutput = document.getElementById("analysis-date-output");
  const rangeTrack = document.getElementById("analysis-date-track");
  const dateReset = document.getElementById("analysis-date-reset");
  const placeVisibleCount = document.getElementById("analysis-place-visible-count");
  const INITIAL_RANKING_LIMIT = 20;
  const INITIAL_PERFORMER_LIMIT = 12;
  const INITIAL_EDITION_LIMIT = 12;
  const INITIAL_PLACE_LIMIT = 17;
  let database;
  const expandedRankings = new Set();
  let showAllPlaces = false;

  function chronologyLabel(state) {
    const first = state.start === Analysis.EARLY_YEAR ? "≤1915" : state.start;
    return state.start === state.end ? String(first) : `${first}–${state.end}`;
  }

  function selectionSuffix(state) {
    const location = state.place || state.country;
    const geography = location ? ` in ${location}` : "";
    const { min, max } = Analysis.bounds(database);
    if (state.start === min && state.end === max) return geography;
    const sameCentury = Math.floor(state.start / 100) === Math.floor(state.end / 100);
    const dates = state.start !== state.end && state.start > Analysis.EARLY_YEAR && sameCentury
      ? `${state.start}–${String(state.end).slice(-2)}` : chronologyLabel(state);
    return `${geography}, ${dates}`;
  }

  function initialState() {
    const params = new URLSearchParams(window.location.search);
    return {
      metric: params.get("metric") === "performances" ? "performances" : "programs",
      editionCount: params.get("edition_count") === "pieces" ? "pieces" : "concerts",
      group: params.get("group") === "decade" ? "decade" : "year",
      place: params.get("place") || "",
      country: params.get("country") || "",
      ranking: params.get("ranking") !== "performers" && Object.hasOwn(Analysis.types, params.get("ranking")) ? params.get("ranking") : "composers",
      secondary: params.get("secondary") === "places" && params.get("ranking") !== "performers" ? "places" : "performers",
      ...Analysis.range(database, params.get("start"), params.get("end")),
    };
  }

  function currentState() {
    return {
      metric: document.querySelector("[data-analysis-metric][aria-pressed=true]")?.dataset.analysisMetric || "programs",
      editionCount: document.querySelector("[data-analysis-edition-count][aria-pressed=true]")?.dataset.analysisEditionCount || "concerts",
      group: document.querySelector("[data-analysis-group][aria-pressed=true]")?.dataset.analysisGroup || "year",
      place: placeSelect?.value || "",
      country: countrySelect?.value || "",
      ranking: document.querySelector("[data-analysis-ranking][aria-pressed=true]")?.dataset.analysisRanking || "composers",
      secondary: document.querySelector("[data-analysis-secondary][aria-pressed=true]")?.dataset.analysisSecondary || "performers",
      ...Analysis.range(database, startInput.value, endInput.value),
    };
  }

  function persist(state) {
    const params = new URLSearchParams();
    if (state.metric !== "programs") params.set("metric", state.metric);
    if (state.editionCount === "pieces") params.set("edition_count", "pieces");
    if (state.group !== "year") params.set("group", state.group);
    if (state.place) params.set("place", state.place);
    if (state.country) params.set("country", state.country);
    if (state.ranking !== "composers") params.set("ranking", state.ranking);
    if (state.secondary === "places") params.set("secondary", "places");
    const { min, max } = Analysis.bounds(database);
    if (state.start !== min) params.set("start", state.start);
    if (state.end !== max) params.set("end", state.end);
    history.replaceState(null, "", `${window.location.pathname}${params.toString() ? `?${params}` : ""}`);
  }

  function inProjectRange(concert) {
    return !concert.year || (concert.year >= database.minYear && concert.year <= database.maxYear);
  }

  function selectedConcerts(state) {
    return Analysis.selectedConcerts(database, state);
  }

  function groupedActivity(concerts, state) {
    return Analysis.activity(database, concerts, state);
  }

  function populatePlaces(country, selected) {
    if (!placeSelect) return;
    const places = [...new Set(database.concerts.filter(inProjectRange)
      .filter((concert) => !country || Analysis.countryKey(concert) === country).map(placeKey))]
      .filter((place) => place !== "Place not recorded").sort();
    placeSelect.replaceChildren(new Option("All places", ""));
    places.forEach((place) => placeSelect.add(new Option(place, place)));
    placeSelect.value = places.includes(selected) ? selected : "";
  }

  function renderYearChart(concerts, state) {
    if (!yearChart) return;
    const points = groupedActivity(concerts, state);
    if (!points.length) {
      yearChart.innerHTML = '<p class="chart-empty">No dated records match this selection.</p>';
      return;
    }

    const width = Math.max(204, yearChart.clientWidth || 697);
    const height = 195.5;
    const margin = { top: 13.6, right: 10.2, bottom: 34, left: 37.4 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const maximum = Math.max(1, ...points.map(([, value]) => value));
    const slot = plotWidth / points.length;
    const barWidth = Math.max(1.7, Math.min(18.7, slot * 0.7));
    const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.min(10, Math.floor(plotWidth / 55.25)))));
    const lastPoint = points.length - 1;
    const bars = points.map(([key, value], index) => {
      const barHeight = (value / maximum) * plotHeight;
      const x = margin.left + index * slot + (slot - barWidth) / 2;
      const y = margin.top + plotHeight - barHeight;
      const early = key === Analysis.EARLY_YEAR;
      const label = early ? "≤1915" : state.group === "decade" ? (key === 1916 ? "1916–1919" : `${key}s`) : key;
      const lastYear = early ? Analysis.EARLY_YEAR : state.group === "decade" ? (key === 1916 ? 1919 : key + 9) : key;
      const outside = key > state.end || lastYear < state.start;
      const labelX = (x + barWidth / 2).toFixed(2);
      const showTick = index === 0 || index === lastPoint || index % labelEvery === 0 && (lastPoint - index) * slot >= 55.25;
      const tick = DB.escapeHtml(label);
      const intensity = value / maximum;
      const color = `rgb(${[[185, 36], [212, 91], [194, 69]].map(([light, dark]) => Math.round(light + (dark - light) * intensity)).join(", ")})`;
      const marks = `<rect class="chart-bar-mark${outside ? " is-outside-range" : ""}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barWidth.toFixed(2)}" height="${barHeight.toFixed(2)}" style="fill:${color}"><title>${DB.escapeHtml(label)}: ${value}</title></rect>`;
      return `<g>${marks}${showTick ? `<text class="chart-axis-label" x="${labelX}" y="${height - 15.3}" text-anchor="middle">${tick}</text>` : ""}</g>`;
    }).join("");
    const guideValues = [0, Math.ceil(maximum / 2), maximum];
    const guides = guideValues.map((value) => {
      const y = margin.top + plotHeight - (value / maximum) * plotHeight;
      return `<g><line class="chart-grid-line" x1="${margin.left}" x2="${width - margin.right}" y1="${y}" y2="${y}"></line><text class="chart-axis-label" x="${margin.left - 6.8}" y="${y + 3.4}" text-anchor="end">${value}</text></g>`;
    }).join("");
    const metricLabel = state.metric === "performances" ? "performed items" : "concert programs";
    yearChart.setAttribute("aria-label", `${metricLabel} over time, starting with one combined ≤1915 bin. Selected chronology: ${chronologyLabel(state)}. Years outside the selection are dimmed. Highest count: ${maximum}.`);
    yearChart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">${guides}${bars}</svg>`;
  }

  function updateExpansionControl(button, status, shown, total, label, initialLimit, expanded) {
    if (status) {
      status.textContent = total
        ? `Showing ${shown.toLocaleString()} of ${total.toLocaleString()} ${label}.`
        : `No ${label} to show.`;
    }
    if (!button) return;
    button.hidden = total <= initialLimit;
    button.setAttribute("aria-expanded", String(expanded && total > initialLimit));
    button.textContent = expanded
      ? `Show top ${initialLimit.toLocaleString()}`
      : `Show all ${total.toLocaleString()} ${label}`;
  }

  function resultUrl(url, state) {
    const parsed = new URL(url, window.location.href);
    const { min, max } = Analysis.bounds(database);
    if (state.start !== min) parsed.searchParams.set("from", state.start);
    if (state.end !== max) parsed.searchParams.set("to", state.end);
    if (state.place) parsed.searchParams.set("place", state.place);
    if (state.country) parsed.searchParams.set("country", state.country);
    return `${parsed.pathname}${parsed.search}`;
  }

  function editionLabel(edition, fallback) {
    const shortTitles = {
      "EDN:Aubry_1908": "Cent motets du XIIIe Siècle",
    };
    const title = shortTitles[edition.id] ||
      String(edition.article_title || edition.container_title || fallback).split(":")[0].trim();
    const words = title.split(/\s+/);
    const shortTitle = title.length > 75 && words.length > 8
      ? words.slice(0, 8).join(" ") + "…"
      : title;
    const editor = edition.editor;
    const editorRole = /\s(?:and|und|&)\s|;/.test(editor || "") ? "eds." : "ed.";
    const credit = edition.author || (editor ? `${editor}, ${editorRole}` : "");
    const year = edition.publication_year;
    const citation = [credit, `<cite>${DB.escapeHtml(shortTitle)}</cite>`,
      edition.author && editor ? `ed. ${editor}` : ""].filter(Boolean);
    if (credit) citation[0] = DB.escapeHtml(credit);
    if (edition.author && editor) citation[2] = DB.escapeHtml(citation[2]);
    return citation.join(", ") + (year ? ` (${DB.escapeHtml(year)})` : "");
  }

  function rankLabel(row, state) {
    const escape = DB.escapeHtml;
    const link = (url, label, className = "") => `<a${className ? ` class="${escape(className)}"` : ""} href="${escape(resultUrl(url, state))}">${label}</a>`;
    let label = escape(row.name);
    let detail = row.detail || "";
    if (state.ranking === "composers") {
      label = DB.personLink(row, "Composer").replace(/href="[^"]*"/, `href="${escape(resultUrl(DB.composerUrl(row), state))}"`);
      const dating = DB.composerDating(database.composersById.get(row.id));
      if (dating) {
        const prefix = dating.prefix === "fl." ? "<i>fl.</i>" : escape(dating.prefix);
        label += ` <span class="composer-dates">(${prefix ? `${prefix} ` : ""}${escape(dating.years)})</span>`;
      }
    } else if (state.ranking === "pieces") {
      label = link(DB.url("/concerts/", { piece: row.key }), `${escape(row.composer)}, <i>${escape(row.title)}</i>`);
      detail = row.items !== row.count ? `${row.items.toLocaleString()} program entries` : "";
    } else if (state.ranking === "sources") {
      const url = row.id ? DB.sourceConcertsUrl(row.source || { id: row.id, sigla: row.name })
        : DB.url("/concerts/", { source_text: row.sourceText });
      const printTitle = row.source?.sigla?.match(/^(.+?)\s+\([^()]*\d{4}[^()]*\)$/)?.[1];
      if (printTitle) label = `<i>${escape(printTitle)}</i>${escape(row.name.slice(printTitle.length))}`;
      label = link(url, label);
    } else if (state.ranking === "editions") {
      if (row.edition) label = editionLabel(row.edition, row.name);
      label = link(DB.url("/concerts/", row.id ? { edition: row.id } : { edition_text: row.name }), label, "edition-citation-link");
      detail = "";
    } else if (state.ranking === "performers") {
      const person = { ...database.people.get(row.id || DB.normalize(row.name)), ...row.person, id: row.id, name: row.name };
      const position = String(person.position || "").trim();
      label = DB.personLink(person, position || [...row.roles].join("; "));
      label = label.replace(/href="[^"]*"/, `href="${escape(resultUrl(DB.personConcertsUrl(row), state))}"`);
      const dating = DB.lifeDating(person.birth_year, person.death_year);
      if (dating) {
        label += ` <span class="composer-dates">(${dating.prefix ? `${escape(dating.prefix)} ` : ""}${escape(dating.years)})</span>`;
      }
      detail = position || [...row.roles].join(" · ");
    }
    return `${label}${detail ? `<small class="rank-detail">${escape(detail)}</small>` : ""}`;
  }

  function renderRanking(concerts, state, panel = "ranking") {
    const chart = panel === "ranking" ? rankingChart : document.getElementById("analysis-performers-chart");
    if (!chart) return;
    const type = Analysis.types[state.ranking];
    const editionsSelected = state.ranking === "editions";
    chart.classList.toggle("edition-ranking-chart", editionsSelected);
    const perPiece = editionsSelected && state.editionCount === "pieces";
    const unit = perPiece ? "pieces" : type.unit;
    const note = perPiece ? "Each edition counts once per performed piece." : type.note;
    if (panel === "ranking") {
      const countToggle = document.getElementById("analysis-edition-count");
      if (countToggle) countToggle.hidden = !editionsSelected;
      const headingUnit = document.getElementById("analysis-ranking-unit");
      if (headingUnit) headingUnit.hidden = editionsSelected;
      const editionUnit = document.getElementById("analysis-edition-unit");
      if (editionUnit) {
        editionUnit.hidden = !editionsSelected;
        editionUnit.textContent = perPiece ? "Pieces" : "Concerts";
      }
    }
    const allRanked = Analysis.ranking(database, concerts, state.ranking, state.editionCount);
    const expanded = expandedRankings.has(state.ranking);
    const initialLimit = state.ranking === "performers" ? INITIAL_PERFORMER_LIMIT
      : state.ranking === "editions" ? INITIAL_EDITION_LIMIT : INITIAL_RANKING_LIMIT;
    const ranked = expanded ? allRanked : allRanked.slice(0, initialLimit);
    const maximum = ranked[0]?.count || 1;
    DB.setText(`#analysis-${panel}-title`, `${type.title}${selectionSuffix(state)}`);
    DB.setText(`#analysis-${panel}-unit`, unit === "concerts" ? "Concerts" : unit === "pieces" ? "Pieces" : "Performed items");
    DB.setText(`#analysis-${panel}-note`, note);
    chart.setAttribute("role", ranked.length ? "list" : "status");
    chart.setAttribute("aria-label", `${ranked.length} of ${allRanked.length} ${type.label} ranked by ${unit}.`);
    chart.innerHTML = ranked.length ? ranked.map((row, index) => `<div class="ranked-bar" role="listitem"><span class="rank-number">${index + 1}</span><span class="rank-label">${rankLabel(row, state)}</span><span class="rank-track" aria-hidden="true"><span style="width:${(row.count / maximum * 100).toFixed(2)}%"></span></span><strong title="${row.count} ${unit}">${row.count.toLocaleString()}</strong></div>`).join("") : `<p class="chart-empty">No ${type.label} recorded for this selection.</p>`;
    updateExpansionControl(
      panel === "ranking" ? rankingMore : document.getElementById("analysis-performers-more"),
      panel === "ranking" ? rankingVisibleCount : document.getElementById("analysis-performers-visible-count"),
      ranked.length,
      allRanked.length,
      type.label,
      initialLimit,
      expanded,
    );
  }

  function placeKey(concert) {
    return Analysis.placeKey(concert);
  }

  function placeTotals(concerts) {
    const totals = new Map();
    concerts.forEach((concert) => {
      const key = placeKey(concert);
      if (!totals.has(key)) totals.set(key, { place: key, programs: 0, performances: 0 });
      const total = totals.get(key);
      total.programs += 1;
      total.performances += concert.programs.length;
    });
    return [...totals.values()].sort((a, b) => b.programs - a.programs || b.performances - a.performances || a.place.localeCompare(b.place));
  }

  function renderPlaceTable(concerts, state) {
    if (!placeTable) return;
    DB.setText("#analysis-place-title", `Places${selectionSuffix(state)}`);
    const allTotals = placeTotals(concerts);
    const totals = showAllPlaces ? allTotals : allTotals.slice(0, INITIAL_PLACE_LIMIT);
    placeTable.innerHTML = totals.length ? totals.map((row) => `<tr><th scope="row"><a href="${DB.escapeHtml(resultUrl(DB.url("/concerts/", { place: row.place }), state))}">${DB.escapeHtml(row.place)}</a></th><td>${row.programs.toLocaleString()}</td><td>${row.performances.toLocaleString()}</td></tr>`).join("") : '<tr><td colspan="3" class="table-empty">No places match this selection.</td></tr>';
    updateExpansionControl(
      placeMore,
      placeVisibleCount,
      totals.length,
      allTotals.length,
      "places",
      INITIAL_PLACE_LIMIT,
      showAllPlaces,
    );
  }

  function render() {
    const state = currentState();
    persist(state);
    const metricTitle = state.metric === "performances" ? "Performed items" : "Programs";
    const activityTitle = `${metricTitle}${selectionSuffix(state) || ` by ${state.group === "decade" ? "Decade" : "Year"}`}`;
    DB.setText("#analysis-activity-title", activityTitle);
    const concerts = selectedConcerts(state);
    const itemCount = concerts.reduce((total, concert) => total + concert.programs.length, 0);
    if (summary) summary.innerHTML = `<strong>${concerts.length.toLocaleString()} concert programs · ${itemCount.toLocaleString()} performed items</strong>${state.country || state.place ? `<span>${DB.escapeHtml(state.place || state.country)}</span>` : ""}`;
    rangeOutput.textContent = chronologyLabel(state);
    const { min, max } = Analysis.bounds(database);
    const span = Math.max(1, max - min);
    rangeTrack.style.setProperty("--range-start", `${(state.start - min) / span * 100}%`);
    rangeTrack.style.setProperty("--range-end", `${(state.end - min) / span * 100}%`);
    startInput.setAttribute("aria-valuetext", state.start === min ? "≤1915" : `${state.start}`);
    endInput.setAttribute("aria-valuetext", state.end === min ? "≤1915" : `${state.end}`);
    startInput.style.zIndex = state.start === max ? "3" : "2";
    dateReset.hidden = state.start === min && state.end === max;
    // Keep the overview stationary while the slider filters all downstream totals.
    renderYearChart(Analysis.selectedConcerts(database, state, true), state);
    renderRanking(concerts, state);
    renderPlaceTable(concerts, state);
    renderRanking(concerts, { ...state, ranking: "performers" }, "performers");
    const performersSelected = state.secondary === "performers";
    const placesPanel = document.getElementById("analysis-places-panel");
    const performersPanel = document.getElementById("analysis-performers-panel");
    if (placesPanel) placesPanel.hidden = performersSelected;
    if (performersPanel) performersPanel.hidden = !performersSelected;
    document.getElementById("analysis-secondary-card")?.setAttribute("aria-labelledby", performersSelected ? "analysis-performers-title" : "analysis-place-title");
    page.setAttribute("aria-busy", "false");
  }

  DB.loadData().then((loaded) => {
    database = loaded;
    const state = initialState();
    const { min, max } = Analysis.bounds(database);
    [startInput, endInput].forEach((input) => {
      input.min = min;
      input.max = max;
      input.addEventListener("input", () => {
        if (Number(startInput.value) > Number(endInput.value)) {
          if (input === startInput) startInput.value = endInput.value;
          else endInput.value = startInput.value;
        }
        render();
      });
    });
    startInput.value = state.start;
    endInput.value = state.end;
    DB.setText("#analysis-first-year", "≤1915");
    DB.setText("#analysis-last-year", max);
    dateReset.addEventListener("click", () => {
      startInput.value = min;
      endInput.value = max;
      render();
    });
    document.querySelectorAll("[data-analysis-ranking]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.analysisRanking === state.ranking));
      button.addEventListener("click", () => {
        document.querySelectorAll("[data-analysis-ranking]").forEach((candidate) => {
          candidate.setAttribute("aria-pressed", String(candidate === button));
        });
        render();
      });
    });
    document.querySelectorAll("[data-analysis-edition-count]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.analysisEditionCount === state.editionCount));
      button.addEventListener("click", () => {
        document.querySelectorAll("[data-analysis-edition-count]").forEach((candidate) => {
          candidate.setAttribute("aria-pressed", String(candidate === button));
        });
        render();
      });
    });
    document.querySelectorAll("[data-analysis-secondary]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.analysisSecondary === state.secondary));
      button.addEventListener("click", () => {
        document.querySelectorAll("[data-analysis-secondary]").forEach((candidate) => {
          candidate.setAttribute("aria-pressed", String(candidate === button));
        });
        render();
      });
    });
    document.querySelectorAll("[data-analysis-metric]").forEach((button) => {
      const active = button.dataset.analysisMetric === state.metric;
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("is-active", active);
      button.addEventListener("click", () => {
        document.querySelectorAll("[data-analysis-metric]").forEach((candidate) => {
          const selected = candidate === button;
          candidate.setAttribute("aria-pressed", String(selected));
          candidate.classList.toggle("is-active", selected);
        });
        render();
      });
    });
    document.querySelectorAll("[data-analysis-group]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.analysisGroup === state.group));
      button.addEventListener("click", () => {
        document.querySelectorAll("[data-analysis-group]").forEach((candidate) => {
          candidate.setAttribute("aria-pressed", String(candidate === button));
        });
        render();
      });
    });
    if (countrySelect) {
      const programCounts = new Map();
      database.concerts.forEach((concert) => {
        const country = String(concert.country || "").trim();
        if (country) programCounts.set(country, (programCounts.get(country) || 0) + 1);
      });
      [...programCounts.keys()].sort().forEach((country) => {
        countrySelect.add(new Option(`${country} [${programCounts.get(country).toLocaleString()}]`, country));
      });
      countrySelect.value = programCounts.has(state.country) ? state.country : "";
      countrySelect.addEventListener("change", () => {
        populatePlaces(countrySelect.value, placeSelect?.value || "");
        render();
      });
    }
    if (placeSelect) {
      populatePlaces(countrySelect?.value || "", state.place);
      placeSelect.addEventListener("change", render);
    }
    rankingMore?.addEventListener("click", () => {
      const type = currentState().ranking;
      if (expandedRankings.has(type)) expandedRankings.delete(type);
      else expandedRankings.add(type);
      render();
    });
    document.getElementById("analysis-performers-more")?.addEventListener("click", () => {
      if (expandedRankings.has("performers")) expandedRankings.delete("performers");
      else expandedRankings.add("performers");
      render();
    });
    placeMore?.addEventListener("click", () => {
      showAllPlaces = !showAllPlaces;
      render();
    });
    render();
    window.addEventListener?.("resize", () => {
      const current = currentState();
      renderYearChart(Analysis.selectedConcerts(database, current, true), current);
    });
    DB.setupPersonPreviews(database);
  }).catch((error) => DB.showError(page, error, "The data analysis could not be prepared."));
}());
