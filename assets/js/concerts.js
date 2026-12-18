(function () {
  "use strict";

  const DB = window.ConcertDB;
  const MapUI = window.ConcertMapUI;
  const Autocomplete = window.ConcertSearchAutocomplete;
  const Results = window.ConcertResults;
  const search = document.getElementById("program-search");
  const searchForm = document.getElementById("program-search-form");
  const imagesOnly = document.getElementById("concert-images-only");
  const count = document.getElementById("program-count");
  const list = document.getElementById("program-list");
  const results = document.getElementById("program-results");
  const empty = document.getElementById("program-empty");
  const startInput = document.getElementById("date-start");
  const endInput = document.getElementById("date-end");
  const rangeOutput = document.getElementById("date-range-output");
  const rangeTrack = document.querySelector(".dual-range");
  const histogram = document.getElementById("date-histogram");
  const timelinePanel = document.getElementById("concert-date-filter");
  const cardTemplate = document.getElementById("program-card-template");
  const heading = document.getElementById("concerts-heading");
  const eyebrow = document.getElementById("concerts-eyebrow");
  const browser = document.querySelector(".concert-browser");
  const mapView = document.getElementById("concert-map-view");
  const authorityContext = document.getElementById("authority-context");
  const authorityContextIdentity = document.getElementById("authority-context-identity");
  const composerPerformanceCounts = document.getElementById("composer-performance-counts");
  const authorityContextLinks = document.getElementById("authority-context-links");
  const authorityContextDetails = document.getElementById("authority-context-details");
  const personReferences = document.getElementById("person-references");
  const composerProfile = document.getElementById("composer-profile");
  const concertsToolbar = document.querySelector(".concerts-toolbar");
  const composerWorks = document.getElementById("composer-works");
  const composerWorksChart = document.getElementById("composer-works-chart");
  const composerWorksToggle = document.getElementById("composer-works-toggle");
  const composerWorksScale = document.getElementById("composer-works-scale");
  const sourceCatalogLinks = document.getElementById("source-catalog-links");
  const clearSearch = document.getElementById("concert-clear-search");
  const programPreview = document.getElementById("concert-program-preview");
  const programPreviewTitle = document.getElementById("concert-program-preview-title");
  const programPreviewMeta = document.getElementById("concert-program-preview-meta");
  const programPreviewImage = document.getElementById("concert-program-preview-image");
  const programPreviewOrder = document.getElementById("concert-program-preview-order");
  const programPreviewLink = document.getElementById("concert-program-preview-link");
  const timeline = { startInput, endInput, output: rangeOutput, track: rangeTrack, histogram };

  if (!DB || !MapUI || !Results || !search || !list || !startInput || !endInput) return;

  let database;
  let maps;
  let matchingConcerts = [];
  let composerWorksExpanded = false;
  let composerWorksSelection = "";
  let selectedId = "";
  let previewedId = "";
  let previewMapView = null;
  let previewMapRestoreFrame;
  let personId = "";
  let composerId = "";
  let composerName = "";
  let sourceId = "";
  let cityFilter = "";
  let countryFilter = "";
  let sourceTextFilter = "";
  let editionId = "";
  let editionTextFilter = "";
  let pieceFilter = "";
  let placeFilter = "";

  function queryState() {
    const params = new URLSearchParams(window.location.search);
    const from = Number(params.get("from"));
    const to = Number(params.get("to"));
    return {
      query: params.get("q") || "",
      imagesOnly: params.get("images") === "1",
      from: Number.isFinite(from) && from ? MapUI.clamp(from, MapUI.TIMELINE_MIN, MapUI.TIMELINE_MAX) : MapUI.TIMELINE_MIN,
      to: Number.isFinite(to) && to ? MapUI.clamp(to, MapUI.TIMELINE_MIN, MapUI.TIMELINE_MAX) : MapUI.TIMELINE_MAX,
      selected: DB.programId(params.get("program")),
      person: params.get("person") || "",
      composer: DB.composerId(params.get("composer")),
      composerName: params.get("composer_name") || "",
      source: params.get("source") || "",
      city: params.get("city") || "",
      country: params.get("country") || "",
      sourceText: params.get("source_text") || "",
      edition: params.get("edition") || "",
      editionText: params.get("edition_text") || "",
      piece: params.get("piece") || "",
      place: params.get("place") || "",
    };
  }

  function currentFilters() {
    return {
      query: search.value.trim(),
      imagesOnly: imagesOnly?.checked === true,
      from: Number(startInput.value),
      to: Number(endInput.value),
      selected: selectedId,
      person: personId,
      composer: composerId,
      composerName,
      source: sourceId,
      city: cityFilter,
      country: countryFilter,
      sourceText: sourceTextFilter,
      edition: editionId,
      editionText: editionTextFilter,
      piece: pieceFilter,
      place: placeFilter,
    };
  }

  function persist(filters, replace) {
    const params = new URLSearchParams();
    if (filters.query) params.set("q", filters.query);
    if (filters.imagesOnly) params.set("images", "1");
    if (filters.from > MapUI.TIMELINE_MIN) params.set("from", filters.from);
    if (filters.to < MapUI.TIMELINE_MAX) params.set("to", filters.to);
    if (filters.selected) params.set("program", DB.programSlug(filters.selected));
    if (filters.person) params.set("person", filters.person);
    if (filters.composer) params.set("composer", DB.composerSlug(filters.composer));
    if (filters.composerName) params.set("composer_name", filters.composerName);
    if (filters.source) params.set("source", filters.source);
    if (filters.city) params.set("city", filters.city);
    if (filters.country) params.set("country", filters.country);
    if (filters.sourceText) params.set("source_text", filters.sourceText);
    if (filters.edition) params.set("edition", filters.edition);
    if (filters.editionText) params.set("edition_text", filters.editionText);
    if (filters.piece) params.set("piece", filters.piece);
    if (filters.place) params.set("place", filters.place);
    const method = replace ? "replaceState" : "pushState";
    history[method](null, "", `${window.location.pathname}${params.toString() ? `?${params}` : ""}`);
  }

  function chronologyConcerts(filters) {
    return Results.chronologyConcerts(database, filters);
  }

  function setCardLine(node, value) {
    if (!node) return;
    node.textContent = value;
    node.title = value;
    node.hidden = !value;
  }

  function renderAuthorityLinks(container, person) {
    if (!container) return;
    const identifiers = DB.personAuthorityIdentifiers(person);
    const fragment = document.createDocumentFragment();
    identifiers.forEach((identifier) => {
      const node = document.createElement(identifier.url ? "a" : "span");
      node.textContent = [identifier.label, identifier.value].filter(Boolean).join(" ");
      if (identifier.url) {
        node.href = identifier.url;
        node.target = "_blank";
        node.rel = "noopener";
        node.append(document.createTextNode(" ↗"));
      }
      fragment.append(node);
    });
    container.replaceChildren(fragment);
    container.hidden = identifiers.length === 0;
  }

  function renderSourceLinks(source) {
    if (!sourceCatalogLinks) return;
    const links = sourceCatalogLinks.querySelectorAll("[data-source-url]");
    links.forEach((link) => {
      const url = String(source?.[link.dataset.sourceUrl] || "").trim();
      link.hidden = !url;
      if (url) link.href = url;
      else link.removeAttribute("href");
    });
    sourceCatalogLinks.hidden = !sourceCatalogLinks.querySelector("a[href]");
  }

  function renderCardHits(container, concert, filters) {
    if (!container) return;
    const hits = Results.hits(concert, filters, database);
    container.hidden = !hits.programs.length && !hits.people.length;
    if (container.hidden) return;
    const fragment = document.createDocumentFragment();
    if (hits.programs.length) {
      const label = document.createElement("span");
      label.className = "program-hits-label";
      label.textContent = filters.composer || filters.composerName ? "Pieces" : "Matching pieces";
      const pieces = document.createElement("ul");
      hits.programs.forEach((program) => {
        const item = document.createElement("li");
        const link = document.createElement("a");
        const title = document.createElement("em");
        title.textContent = program.work_name || program.standardized_work_name || "Untitled work";
        link.append(title);
        link.href = DB.pieceUrl(program);
        const composer = program.canonical_composer || program.composer_name || "Composer unknown";
        item.append(document.createTextNode(`${composer}, `), link);
        pieces.append(item);
      });
      fragment.append(label, pieces);
    }
    if (hits.people.length) {
      const people = document.createElement("ul");
      people.className = "program-person-hits";
      hits.people.forEach((person) => {
        const item = document.createElement("li");
        item.textContent = `${person.name || DB.displayIdentifier(person.id)} — ${person.role}`;
        people.append(item);
      });
      fragment.append(people);
    }
    container.replaceChildren(fragment);
  }

  function cardFor(concert, filters) {
    const ensemble = String(concert.ensemble || "").trim();
    const direction = (concert.direction || []).filter((person) => person.id !== filters.person).map((person) => person.name).filter(Boolean);
    const directionLabel = direction.length ? `Directed by ${direction.join(", ")}` : "";
    const fragment = cardTemplate.content.cloneNode(true);
    const card = fragment.querySelector("[data-program-card]");
    card.dataset.concertId = concert.id;
    if (concert.id === filters.selected) {
      card.classList.add("is-selected");
    }
    const time = fragment.querySelector("[data-program-date]");
    time.textContent = DB.compactDate(concert);
    if (DB.isoDate(concert)) time.dateTime = DB.isoDate(concert);
    const title = fragment.querySelector("[data-program-title]");
    title.textContent = concert.title || "Untitled concert";
    title.href = DB.programUrl(concert.id);
    const previewButton = fragment.querySelector("[data-program-select]");
    previewButton.setAttribute("aria-label", `Preview program for ${concert.title || "untitled concert"}`);
    previewButton.setAttribute("aria-expanded", String(concert.id === previewedId));
    DB.renderLocation(fragment.querySelector("[data-program-meta]"), concert, { onMapSelect: focusConcertLocation });
    setCardLine(fragment.querySelector("[data-program-ensemble]"), ensemble);
    setCardLine(fragment.querySelector("[data-program-direction]"), directionLabel);
    renderCardHits(fragment.querySelector("[data-program-hits]"), concert, filters);
    return fragment;
  }

  function permittedScan(concert) {
    if (String(concert.image_permissions || "").toLowerCase() !== "yes") return "";
    return String(concert.scan_url || concert.image_url || concert.externally_hosted_image || "").trim();
  }

  function resetProgramPreviewMedia() {
    if (programPreviewImage) {
      programPreviewImage.hidden = true;
      programPreviewImage.removeAttribute("src");
      programPreviewImage.alt = "";
      programPreviewImage.onerror = null;
    }
    if (programPreviewOrder) {
      programPreviewOrder.hidden = true;
      programPreviewOrder.replaceChildren();
    }
  }

  function renderPreviewProgramOrder(concert) {
    if (!programPreviewOrder) return;
    programPreviewOrder.replaceChildren();
    const details = window.ConcertProgramDetails;
    const heading = document.createElement("h3");
    heading.textContent = concert.title || "Untitled concert";
    const metadata = document.createElement("p");
    metadata.className = "preview-program-meta";
    metadata.textContent = [(concert.date || DB.compactDate(concert)), DB.locationLabel(concert)].filter(Boolean).join(" · ");
    programPreviewOrder.append(heading, metadata);

    if (concert.ensemble) {
      const ensemble = document.createElement("p");
      ensemble.className = "preview-program-ensemble";
      ensemble.textContent = concert.ensemble;
      programPreviewOrder.append(ensemble);
    }
    if (["introduction", "direction", "performers"].some((group) => concert[group]?.length)) {
      const peopleHeading = document.createElement("h4");
      peopleHeading.textContent = "People";
      const people = document.createElement("dl");
      people.className = "people-list preview-program-people";
      details.displayPeople(concert, database, people);
      programPreviewOrder.append(peopleHeading, people);
    }

    const worksHeading = document.createElement("h4");
    worksHeading.textContent = "Medieval and Renaissance works";
    programPreviewOrder.append(worksHeading);
    if (!concert.programs.length) {
      const emptyProgram = document.createElement("p");
      emptyProgram.textContent = "The program order has not yet been entered.";
      programPreviewOrder.append(emptyProgram);
      programPreviewOrder.hidden = false;
      return;
    }
    const items = document.createElement("ol");
    items.className = "preview-program-items";
    concert.programs.forEach((program) => {
      const item = document.createElement("li");
      const work = document.createElement("a");
      const title = document.createElement("em");
      title.textContent = program.work_name || program.standardized_work_name || "Untitled work";
      work.href = DB.pieceUrl(program);
      work.append(title);
      const composer = document.createElement("div");
      composer.className = "preview-program-composers";
      details.displayComposerCredits(composer, program, database);
      const references = document.createElement("div");
      references.className = "program-item-references";
      details.displayProgramReferences(references, program, database);
      if (Number(program.order)) item.value = Number(program.order);
      item.append(work, composer, references);
      items.append(item);
    });
    programPreviewOrder.append(items);
    programPreviewOrder.hidden = false;
  }

  function showProgramPreview(concert) {
    window.ConcertEditionScans?.restoreProgram({ focus: false });
    if (!programPreview || !mapView) return;
    window.cancelAnimationFrame(previewMapRestoreFrame);
    if (programPreview.hidden) previewMapView = maps?.captureView() || null;
    previewedId = concert.id;
    selectedId = concert.id;
    const filters = currentFilters();
    persist(filters, true);
    renderList(matchingConcerts, filters);

    const title = concert.title || "Untitled concert";
    const location = DB.locationLabel(concert);
    if (programPreviewTitle) programPreviewTitle.textContent = title;
    if (programPreviewMeta) programPreviewMeta.textContent = [DB.compactDate(concert), location].filter(Boolean).join(" · ");
    if (programPreviewLink) {
      programPreviewLink.href = DB.programUrl(concert.id);
      programPreviewLink.setAttribute("aria-label", `View concert page for ${title}`);
    }
    resetProgramPreviewMedia();

    const scan = permittedScan(concert);
    const preview = database.programPreviewsById.get(concert.id);
    const firstPage = scan && (preview?.preview_url ? DB.path(preview.preview_url) : /\.pdf(?:$|[?#])/i.test(scan) ? "" : scan);
    if (firstPage && programPreviewImage) {
      programPreviewImage.src = firstPage;
      programPreviewImage.alt = `First page of the program for ${title}`;
      programPreviewImage.hidden = false;
      programPreviewImage.onerror = () => {
        programPreviewImage.hidden = true;
        renderPreviewProgramOrder(concert);
      };
    } else {
      renderPreviewProgramOrder(concert);
    }

    mapView.hidden = true;
    programPreview.hidden = false;
    document.body.classList.add("has-program-preview");
    window.requestAnimationFrame(() => {
      const isCompact = window.matchMedia("(max-width: 850px)").matches;
      programPreview.focus({ preventScroll: !isCompact });
      if (isCompact) programPreview.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function hideProgramPreview(options) {
    window.ConcertEditionScans?.restoreProgram({ focus: false });
    const settings = options || {};
    if (!programPreview || programPreview.hidden) return;
    const restoreId = previewedId;
    const restoreMapView = settings.restoreMapView !== false ? previewMapView : null;
    previewMapView = null;
    previewedId = "";
    resetProgramPreviewMedia();
    programPreview.hidden = true;
    document.body.classList.remove("has-program-preview");
    if (mapView) mapView.hidden = false;
    if (settings.rerender !== false) renderList(matchingConcerts, currentFilters());
    window.cancelAnimationFrame(previewMapRestoreFrame);
    if (maps) {
      previewMapRestoreFrame = window.requestAnimationFrame(() => {
        if (mapView?.hidden) return;
        if (restoreMapView) maps.restoreView(restoreMapView);
        else maps.invalidate();
      });
    }
    if (settings.restoreFocus !== false && restoreId) {
      window.requestAnimationFrame(() => {
        document.querySelector(`[data-concert-id="${CSS.escape(restoreId)}"] [data-program-select]`)?.focus({ preventScroll: true });
      });
    }
  }

  function focusConcertLocation(concert) {
    if (!maps) return;
    hideProgramPreview({ restoreFocus: false, restoreMapView: false });
    window.cancelAnimationFrame(previewMapRestoreFrame);
    maps.focusConcert(concert);
    if (window.matchMedia("(max-width: 850px)").matches) {
      mapView?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderList(concerts, filters) {
    const fragment = document.createDocumentFragment();
    concerts.forEach((concert) => fragment.append(cardFor(concert, filters)));
    list.replaceChildren(fragment);
    results?.setAttribute("aria-busy", "false");
    if (empty) empty.hidden = concerts.length !== 0;
    const totalLabel = `${concerts.length.toLocaleString()} ${concerts.length === 1 ? "concert" : "concerts"}`;
    if (heading && !filters.piece && !filters.composer && !filters.composerName && !filters.person && !filters.source) {
      const filtered = Boolean(Results.selectionLabel(filters, database) || filters.imagesOnly
        || filters.from !== MapUI.TIMELINE_MIN || filters.to !== MapUI.TIMELINE_MAX);
      heading.textContent = `${filtered ? "" : "All "}${totalLabel}`;
      document.title = `${heading.textContent} · Early Music Concerts`;
    }
    const composerSelected = !filters.piece && Boolean(filters.composer || filters.composerName);
    if (count) {
      count.hidden = composerSelected;
      count.textContent = totalLabel;
    }
    if (composerPerformanceCounts) {
      composerPerformanceCounts.hidden = !composerSelected;
      if (composerSelected) {
        const totals = Results.composerCounts(concerts, filters, database);
        composerPerformanceCounts.querySelector("[data-composer-concert-count]").textContent = totals.concerts.toLocaleString();
        composerPerformanceCounts.querySelector("[data-composer-concert-label]").textContent = totals.concerts === 1 ? "concert" : "concerts";
        composerPerformanceCounts.querySelector("[data-composer-piece-count]").textContent = totals.pieces.toLocaleString();
        composerPerformanceCounts.querySelector("[data-composer-piece-label]").textContent = totals.pieces === 1 ? "piece performed" : "pieces performed";
      }
    }
  }

  function renderMaps(filters) {
    window.cancelAnimationFrame(previewMapRestoreFrame);
    maps.render(matchingConcerts, {
      availabilityConcerts: chronologyConcerts(filters),
      selectedId: filters.selected,
      useContext: !filters.query
        && !filters.imagesOnly
        && !filters.person
        && !filters.composer
        && !filters.composerName
        && !filters.source
        && !filters.city
        && !filters.country
        && !filters.sourceText
        && !filters.edition
        && !filters.editionText
        && !filters.piece
        && !filters.place
        && filters.from === MapUI.TIMELINE_MIN
        && filters.to === MapUI.TIMELINE_MAX,
    });
    window.requestAnimationFrame(() => maps.invalidate());
  }

  function renderSelectionLabel(container, filters, label) {
    if (!container) return;
    const piece = Results.pieceSelection(filters, database);
    if (!piece) {
      const source = database.sourcesById.get(filters.source);
      const printTitle = source?.sigla?.match(/^(.+?)\s+\([^()]*\d{4}[^()]*\)$/)?.[1];
      if (printTitle && label.startsWith(printTitle)) {
        const title = document.createElement("em");
        title.textContent = printTitle;
        container.replaceChildren(title, document.createTextNode(label.slice(printTitle.length)));
      } else {
        container.textContent = label;
      }
      return;
    }
    const title = document.createElement("em");
    title.textContent = piece.title;
    container.replaceChildren(document.createTextNode(`${piece.composer}, `), title);
  }

  function renderComposerWorks(concerts, filters) {
    if (!composerWorks || !composerWorksChart) return;
    const selected = !filters.piece && Boolean(filters.composer || filters.composerName);
    const selection = selected ? JSON.stringify([filters.composer, filters.composerName]) : "";
    if (selection !== composerWorksSelection) {
      composerWorksExpanded = false;
      composerWorksSelection = selection;
    }
    const rankedWorks = selected ? Results.composerWorks(concerts, filters, database, 10) : [];
    if (rankedWorks.length <= 5) composerWorksExpanded = false;
    const works = rankedWorks.slice(0, composerWorksExpanded ? 10 : 5);
    if (composerWorksToggle) {
      const more = rankedWorks.length - 5;
      composerWorksToggle.hidden = more <= 0;
      composerWorksToggle.setAttribute("aria-expanded", String(composerWorksExpanded));
      composerWorksToggle.textContent = composerWorksExpanded ? "Show fewer" : `Show ${more} more ${more === 1 ? "work" : "works"}`;
    }
    composerWorks.hidden = !works.length;
    if (!works.length) {
      composerWorksChart.replaceChildren();
      return;
    }
    const largest = works[0].count;
    const step = Math.max(1, Math.ceil(largest / 3));
    const maximum = step * 3;
    const rows = works.map((work) => {
      const parameters = { piece: work.key };
      if (filters.from !== MapUI.TIMELINE_MIN) parameters.from = filters.from;
      if (filters.to !== MapUI.TIMELINE_MAX) parameters.to = filters.to;
      if (filters.imagesOnly) parameters.images = "1";
      const query = Results.searchQuery(filters, database);
      if (query) parameters.q = query;
      for (const [filter, parameter] of [["person", "person"], ["source", "source"], ["city", "city"],
        ["country", "country"], ["sourceText", "source_text"], ["edition", "edition"], ["editionText", "edition_text"], ["place", "place"]]) {
        if (filters[filter]) parameters[parameter] = filters[filter];
      }
      const intensity = work.count / largest;
      const channel = (light, dark) => Math.round(light + (dark - light) * intensity);
      const color = `rgb(${channel(132, 36)}, ${channel(171, 91)}, ${channel(151, 69)})`;
      return `<div role="listitem"><a class="composer-work-row" href="${DB.escapeHtml(DB.url("/concerts/", parameters))}">
        <i class="composer-work-title" title="${DB.escapeHtml(work.title)}">${DB.escapeHtml(work.title)}</i>
        <span class="composer-work-track" aria-hidden="true"><span style="width:${(work.count / maximum * 100).toFixed(2)}%;background:${color}"></span></span>
        <span class="composer-work-count">${work.count.toLocaleString()}<span class="sr-only"> ${work.count === 1 ? "concert" : "concerts"}</span></span>
      </a></div>`;
    }).join("");
    composerWorksChart.innerHTML = `<div class="composer-work-bars" role="list">${rows}</div>`;
    if (composerWorksScale) composerWorksScale.innerHTML = `<div class="composer-work-axis" aria-hidden="true">${[0, step, step * 2, maximum].map((tick) => `<span>${tick}</span>`).join("")}</div>
      <p class="composer-work-axis-title">Number of concerts</p>`;
  }

  function renderPersonReferences(person) {
    if (!personReferences) return false;
    personReferences.replaceChildren();
    if (person && authorityContextDetails) authorityContextDetails.after(personReferences);
    if (person) {
      const groups = [
        ["Source:", person.information_source, "", person.source_url],
        ["Literature:", person.literature, person.pages, ""],
      ];
      for (const [label, value, pages, sourceUrl] of groups) {
        const entries = window.ConcertBibliography.references(value, database.editionsById, pages);
        if (!entries.length) continue;
        const row = document.createElement("div");
        row.className = "person-reference-group";
        const heading = document.createElement("strong");
        heading.textContent = label;
        const citations = document.createElement("div");
        row.append(heading, citations);
        entries.forEach((entry) => {
          let url;
          try {
            const candidate = new URL(entry.bibliographic ? "" : (sourceUrl || entry.url));
            if (["http:", "https:"].includes(candidate.protocol) && !candidate.username && !candidate.password) url = candidate.href;
          } catch (_) { /* References without a public URL remain plain citations. */ }
          const citation = document.createElement(url ? "a" : "span");
          citation.className = entry.bibliographic ? "bibliography-entry" : "person-reference-entry";
          if (url) {
            citation.href = url;
            citation.target = "_blank";
            citation.rel = "noopener";
          }
          window.ConcertProgramDetails.appendWithCitations(citation, entry.text, entry.titles);
          citations.append(citation);
        });
        personReferences.append(row);
      }
    }
    personReferences.hidden = !personReferences.childElementCount;
    return !personReferences.hidden;
  }

  function updateAuthorityContext(filters) {
    const composerSelected = !filters.piece && Boolean(filters.composer || filters.composerName);
    const composer = composerSelected ? database.composersById.get(filters.composer) : null;
    const person = !filters.piece && !composerSelected && database.peopleByReference.get(filters.person);
    const source = !filters.piece && !composerSelected && !person && database.sourcesById.get(filters.source);
    const hasAuthorityLayout = composerSelected || Boolean(person);
    concertsToolbar?.classList.toggle("is-composer-view", composerSelected);
    if (composerProfile && authorityContext) {
      if (composerSelected) {
        if (authorityContextDetails) composerProfile.append(authorityContextDetails);
        if (authorityContextLinks) composerProfile.append(authorityContextLinks);
      } else {
        if (authorityContextLinks && composerPerformanceCounts) authorityContext.insertBefore(authorityContextLinks, composerPerformanceCounts);
        if (authorityContextDetails && composerPerformanceCounts) authorityContext.insertBefore(authorityContextDetails, composerPerformanceCounts);
      }
      composerProfile.hidden = !composerSelected;
    }
    if (timelinePanel) timelinePanel.hidden = !hasAuthorityLayout && !source;
    browser?.classList.toggle("is-authority-view", hasAuthorityLayout);
    renderSourceLinks(source);
    renderAuthorityLinks(authorityContextLinks, composer || person);
    const hasPersonReferences = renderPersonReferences(person);

    let section = "Concert programs";
    let name = "All concerts";
    let identity = "";
    let details = "";
    const dating = composer ? DB.composerDating(composer) : null;
    if (filters.piece) {
      section = "Piece";
      name = Results.selectionLabel(filters, database);
    } else if (composerSelected) {
      section = "Composer";
      name = Results.selectionLabel(filters, database);
      if (composer?.places_active) details = `Places active: ${composer.places_active}`;
    } else if (person) {
      section = "Person";
      name = person.name;
      const lifeDates = person.birth_year && person.death_year
        ? `${person.birth_year}–${person.death_year}`
        : (person.birth_year ? `b. ${person.birth_year}` : (person.death_year ? `d. ${person.death_year}` : ""));
      identity = [lifeDates, person.position].filter(Boolean).join(" · ");
      details = String(person.narrative_description || "").trim();
    } else if (source) {
      section = "Musical source";
      name = DB.sourceLabel(source);
    }

    if (authorityContextIdentity) {
      authorityContextIdentity.textContent = identity;
      authorityContextIdentity.hidden = !identity;
    }
    if (authorityContextDetails) {
      if (composerSelected && composer?.places_active) {
        const label = document.createElement("strong");
        label.textContent = "Places active:";
        authorityContextDetails.replaceChildren(label, document.createTextNode(` ${composer.places_active}`));
      } else if (person) {
        authorityContextDetails.innerHTML = DB.narrativeHtml(details);
      } else {
        authorityContextDetails.textContent = details;
      }
      authorityContextDetails.hidden = !details;
    }
    if (authorityContext) {
      const hasLinks = authorityContextLinks && !authorityContextLinks.hidden;
      authorityContext.hidden = person ? !details && !hasPersonReferences : !composerSelected && !identity && !dating && !details && !hasLinks;
    }
    if (eyebrow) {
      eyebrow.textContent = section;
      eyebrow.hidden = section === "Concert programs";
    }
    renderSelectionLabel(heading, filters, name);
    if (heading && dating) {
      const dates = document.createElement("span");
      dates.className = "composer-dates";
      dates.append("(");
      DB.appendDating(dates, dating, "");
      dates.append(")");
      heading.append(" ", dates);
    }
    document.title = `${name} · Early Music Concerts`;
  }

  function update(options) {
    const settings = options || {};
    if (settings.clearSelected) {
      selectedId = "";
      hideProgramPreview({ restoreFocus: false, rerender: false, restoreMapView: false });
    }
    const filters = currentFilters();
    updateAuthorityContext(filters);
    if (clearSearch) {
      const label = Results.selectionLabel({ ...filters, query: "" }, database);
      const hasDates = filters.from !== MapUI.TIMELINE_MIN || filters.to !== MapUI.TIMELINE_MAX;
      clearSearch.hidden = !label && !hasDates;
      renderSelectionLabel(clearSearch.querySelector("[data-active-search-label]"), filters, label || `${filters.from}–${filters.to}`);
      const removeLabel = `Remove ${label || `${filters.from}–${filters.to}`} and show all concerts`;
      clearSearch.title = removeLabel;
      clearSearch.setAttribute("aria-label", removeLabel);
      search.placeholder = clearSearch.hidden ? "Search composers, sources, editions, people, places…" : "Search…";
    }
    const chronology = chronologyConcerts(filters);
    MapUI.setTimelineConcerts(timeline, chronology);
    matchingConcerts = chronology.filter((concert) => MapUI.dateMatches(concert, filters.from, filters.to));
    renderComposerWorks(matchingConcerts, filters);
    persist(filters, settings.replace !== false);
    renderList(matchingConcerts, filters);
    if (settings.resetScroll) {
      const scroller = document.querySelector(".concert-browser-primary");
      if (scroller) scroller.scrollTop = 0;
    }
    renderMaps(filters);
  }

  function selectConcert(concert) {
    selectedId = concert.id;
    const filters = currentFilters();
    persist(filters, false);
    renderList(matchingConcerts, filters);
    document.querySelector(`[data-concert-id="${CSS.escape(concert.id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function applyUrlState() {
    hideProgramPreview({ restoreFocus: false, rerender: false, restoreMapView: false });
    const stored = queryState();
    search.value = Results.searchQuery(stored, database);
    if (imagesOnly) imagesOnly.checked = stored.imagesOnly;
    startInput.value = stored.from;
    endInput.value = Math.max(stored.from, stored.to);
    selectedId = stored.selected;
    personId = stored.person;
    composerId = stored.composer;
    composerName = stored.composerName;
    sourceId = stored.source;
    cityFilter = stored.city;
    countryFilter = stored.country;
    sourceTextFilter = stored.sourceText;
    editionId = stored.edition;
    editionTextFilter = stored.editionText;
    pieceFilter = stored.piece;
    placeFilter = stored.place;
    update({ replace: true });
  }

  DB.loadData().then((loaded) => {
    database = loaded;
    maps = MapUI.createToggleMap({
      nodeId: "concert-map",
      toggleId: "concert-map-toggle",
      statusId: "concert-map-status",
      onSelect: selectConcert,
      zoomControl: true,
      zoomPosition: "bottomright",
    });
    MapUI.initializeTimeline(timeline, database.concerts);
    applyUrlState();
    composerWorksToggle?.addEventListener("click", () => {
      composerWorksExpanded = !composerWorksExpanded;
      renderComposerWorks(matchingConcerts, currentFilters());
    });

    const autocomplete = Autocomplete?.setup(search, database, {
      onChoose(suggestion) {
        search.value = "";
        personId = suggestion.kind === "person" ? suggestion.id : "";
        composerId = suggestion.kind === "composer" ? suggestion.id : "";
        composerName = suggestion.kind === "composer" && !suggestion.id ? suggestion.name : "";
        sourceId = suggestion.kind === "source" ? suggestion.id : "";
        cityFilter = suggestion.kind === "city" ? suggestion.name : "";
        countryFilter = suggestion.kind === "country" ? suggestion.name : "";
        sourceTextFilter = "";
        editionId = suggestion.kind === "edition" ? suggestion.id : "";
        editionTextFilter = "";
        pieceFilter = "";
        placeFilter = "";
        update({ replace: true, resetScroll: true, clearSelected: true });
        results?.focus({ preventScroll: true });
        return true;
      },
    });
    search.addEventListener("input", () => {
      update({ replace: true, resetScroll: true, clearSelected: true });
    });
    searchForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      autocomplete?.close();
      results?.focus({ preventScroll: true });
    });
    startInput.addEventListener("input", () => {
      if (Number(startInput.value) > Number(endInput.value)) endInput.value = startInput.value;
      update({ replace: true, resetScroll: true, clearSelected: true });
    });
    endInput.addEventListener("input", () => {
      if (Number(endInput.value) < Number(startInput.value)) startInput.value = endInput.value;
      update({ replace: true, resetScroll: true, clearSelected: true });
    });
    imagesOnly?.addEventListener("change", () => {
      autocomplete?.close();
      update({ replace: false, resetScroll: true, clearSelected: true });
    });
    function clearFilters() {
      autocomplete?.close();
      search.value = "";
      if (imagesOnly) imagesOnly.checked = false;
      startInput.value = MapUI.TIMELINE_MIN;
      endInput.value = MapUI.TIMELINE_MAX;
      selectedId = "";
      personId = "";
      composerId = "";
      composerName = "";
      sourceId = "";
      cityFilter = "";
      countryFilter = "";
      sourceTextFilter = "";
      editionId = "";
      editionTextFilter = "";
      pieceFilter = "";
      placeFilter = "";
      hideProgramPreview({ restoreFocus: false, rerender: false, restoreMapView: false });
      update({ replace: false, resetScroll: true });
      search.focus();
    }
    clearSearch?.addEventListener("click", clearFilters);
    document.querySelector("[data-clear-program-filters]")?.addEventListener("click", clearFilters);
    list.addEventListener("click", (event) => {
      const trigger = event.target.closest("[data-program-select]");
      if (!trigger) return;
      const card = trigger.closest("[data-concert-id]");
      const concert = database.concertsById.get(card?.dataset.concertId || "");
      if (concert) showProgramPreview(concert);
    });
    document.querySelector("[data-close-program-preview]")?.addEventListener("click", () => hideProgramPreview());
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && programPreview && !programPreview.hidden) {
        event.preventDefault();
        hideProgramPreview();
      }
    });
    window.addEventListener("popstate", applyUrlState);
  }).catch((error) => DB.showError(results || list, error, "Concert programs could not be loaded."));
}());
